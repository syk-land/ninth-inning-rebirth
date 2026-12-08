// Annual Salary Evaluation, 3-Stance Negotiation, & 40-Item Career Cash Shop.

import { getMasterDb } from "../data/dataLoader.js";
import { getClubById } from "../data/teams.js";
import { getPlayerStatCap } from "./player.js";
import { getTrophyGearBonuses } from "./achievements.js";

const STAGE_ORDER = {
  high: 0,
  univ: 1,
  pro2: 2,
  sangmu: 2,
  npb2: 2.5,
  pro1: 3,
  npb: 3.5,
  mlb_a: 4,
  mlb_aa: 5,
  mlb_aaa: 6,
  mlb: 7,
};

function getShopData() {
  const eco = getMasterDb()?.economy;
  return {
    salarySystem: eco?.salarySystem ?? null,
    shopItems: eco?.shopItems ?? [],
    shopById: eco?.shopById ?? new Map(),
  };
}

export const KRW_MAN_PER_USD_MAN = 140;

export function isMlbCurrencyStage(stage) {
  return stage === "mlb" || stage === "mlb_aaa" || stage === "mlb_aa" || stage === "mlb_a";
}

// KBO(만원) <-> MLB(만 달러) 단계 전환 시 보유 자금·표기 연봉 환율 변환 (1만 USD ≈ 140만원 unit)
export function convertPlayerCurrencyOnStageChange(player, fromStage, toStage) {
  if (!player || !fromStage || !toStage) return false;
  const wasMlb = isMlbCurrencyStage(fromStage);
  const nowMlb = isMlbCurrencyStage(toStage);
  if (wasMlb === nowMlb) return false;
  if (!wasMlb && nowMlb) {
    player.money = Math.max(0, Math.round(Number(player.money ?? 0) / KRW_MAN_PER_USD_MAN));
    if (typeof player.salary === "number" && player.salary > 0) {
      player.salary = Math.max(1, Math.round(player.salary / KRW_MAN_PER_USD_MAN));
    }
  } else {
    player.money = Math.max(0, Math.round(Number(player.money ?? 0) * KRW_MAN_PER_USD_MAN));
    if (typeof player.salary === "number" && player.salary > 0) {
      player.salary = Math.max(3000, Math.round(player.salary * KRW_MAN_PER_USD_MAN));
    }
  }
  return true;
}

export function evaluateAnnualSalary(player, seasonStats = player?.seasonStats, club = null) {
  const { salarySystem } = getShopData();
  const stage = player?.stage ?? "high";
  const ss = seasonStats ?? {};
  const isMlb = isMlbCurrencyStage(stage);

  if (stage === "high" || stage === "univ") {
    return { currency: "KRW_MAN", recommendedSalary: 0, estimatedWar: 0 };
  }
  if (stage === "pro2" || stage === "sangmu") {
    return {
      currency: "KRW_MAN",
      recommendedSalary: salarySystem?.currencyRules?.rookieMinSalaryKbo ?? 3000,
      estimatedWar: 0.4,
    };
  }
  if (stage === "npb2") {
    return {
      currency: "KRW_MAN",
      recommendedSalary: 5400,
      estimatedWar: 0.6,
      isNpbDual: true,
    };
  }
  if (stage === "mlb_a" || stage === "mlb_aa" || stage === "mlb_aaa") {
    const minorSal = salarySystem?.currencyRules?.minorSplitSalaryUsd?.[stage] ?? 24;
    return { currency: "USD_MAN", recommendedSalary: minorSal, estimatedWar: 0.8 };
  }

  const bw = salarySystem?.valuationFormula?.batterWarWeights ?? {
    replacementOps: 0.68, opsRunScalePerPa: 0.28, runsPerWin: 10.0,
    kboManWonPerWarNonFa: 8500, kboManWonPerWarFa: 24000, mlbUsdManPerWarArb: 280, mlbUsdManPerWarFa: 620,
  };
  const pw = salarySystem?.valuationFormula?.pitcherWarWeights ?? {
    replacementEra: 5.1, eraRunScalePer9Ip: 0.92, saveBonusWarPerSave: 0.045, runsPerWin: 10.0,
    kboManWonPerWarNonFa: 8800, kboManWonPerWarFa: 25000, mlbUsdManPerWarArb: 295, mlbUsdManPerWarFa: 650,
  };

  let batWar = 0;
  if ((ss.pa ?? 0) > 20) {
    const ab = Math.max(1, ss.ab ?? 0);
    const obp = ((ss.h ?? 0) + (ss.bb ?? 0) + (ss.hbp ?? 0)) / Math.max(1, ss.pa ?? ab);
    const slg = (ss.tb ?? 0) / ab;
    const ops = obp + slg;
    batWar = Math.max(0, ((ops - bw.replacementOps) * bw.opsRunScalePerPa * (ss.pa ?? 0) + 8) / bw.runsPerWin);
  }

  let pitWar = 0;
  const ip = (ss.ipOuts ?? 0) / 3;
  if (ip > 10) {
    const era = ((ss.er ?? 0) * 9) / ip;
    pitWar = Math.max(0, (((pw.replacementEra - era) * (ip / 9) * pw.eraRunScalePer9Ip + 4) / pw.runsPerWin)
      + (ss.sv ?? 0) * pw.saveBonusWarPerSave);
  }

  const estWar = +(batWar + pitWar).toFixed(2);
  const clubMeta = club ?? getClubById(player?.clubId);
  const tierMult = salarySystem?.valuationFormula?.marketTierMultipliers?.[clubMeta?.marketTier ?? "mid"] ?? 1.0;

  if (isMlb) {
    const rate = (player?.isFaSigned ? pw.mlbUsdManPerWarFa : pw.mlbUsdManPerWarArb);
    const base = salarySystem?.currencyRules?.mlbMinSalaryUsd ?? 76;
    return {
      currency: "USD_MAN",
      recommendedSalary: Math.round(Math.max(base, estWar * rate * tierMult)),
      estimatedWar: estWar,
    };
  }

  if (stage === "npb") {
    const baseRate = player?.isFaSigned ? bw.kboManWonPerWarFa : bw.kboManWonPerWarNonFa;
    const rate = baseRate * 1.45;
    const base = 13500;
    return {
      currency: "KRW_MAN",
      recommendedSalary: Math.round(Math.max(base, estWar * rate * tierMult)),
      estimatedWar: estWar,
      isNpbDual: true,
    };
  }

  const rate = player?.isFaSigned ? bw.kboManWonPerWarFa : bw.kboManWonPerWarNonFa;
  const base = salarySystem?.currencyRules?.rookieMinSalaryKbo ?? 3000;
  return {
    currency: "KRW_MAN",
    recommendedSalary: Math.round(Math.max(base, estWar * rate * tierMult)),
    estimatedWar: estWar,
  };
}

export function resolveSalaryNegotiation(player, optionId = "humble_accept", recommendedSalary = 3000, rng = Math.random) {
  const { salarySystem } = getShopData();
  const options = salarySystem?.valuationFormula?.negotiationOptions ?? [
    { id: "humble_accept", salaryMult: 1.0, trustDelta: 8, holdoutRisk: 0.0, failPenaltyMult: 1.0 },
    { id: "data_counter", salaryMult: 1.15, trustDelta: -2, holdoutRisk: 0.15, failPenaltyMult: 0.95 },
    { id: "hardball_agent", salaryMult: 1.32, trustDelta: -10, holdoutRisk: 0.35, failPenaltyMult: 0.9 },
  ];
  const opt = options.find((o) => o.id === optionId) ?? options[0];
  const bonuses = getEquippedShopBonuses(player);
  const adjRisk = Math.max(0, (opt.holdoutRisk ?? 0) * (bonuses.holdoutRiskMult ?? 1.0));
  const agentBoost = 1 + (bonuses.salaryNegotiationBonusPct ?? 0) / 100;

  const failed = rng() < adjRisk;
  const mult = failed ? (opt.failPenaltyMult ?? 0.9) : (opt.salaryMult ?? 1.0);
  const agreedSalary = Math.round(recommendedSalary * mult * agentBoost);

  if (player) {
    player.salary = agreedSalary;
    player.money = Math.max(0, Number(player.money ?? 0)) + agreedSalary;
    player.clubTrust = Math.max(0, Math.min(100, (player.clubTrust ?? 50) + (failed ? -8 : (opt.trustDelta ?? 0))));
  }
  return {
    optionId: opt.id,
    failed,
    agreedSalary,
    trustDelta: failed ? -8 : (opt.trustDelta ?? 0),
  };
}

export function getCareerShopCatalog(stage = "high", category = null) {
  const { shopItems } = getShopData();
  const curOrder = STAGE_ORDER[stage] ?? 0;
  return shopItems.filter((it) => {
    // 장비는 업적/대회 우승 부상 전용으로 전환 — 구단 상점에서 제외
    if (it.category === "gear") return false;
    if (category && it.category !== category) return false;
    const reqOrder = STAGE_ORDER[it.stageUnlock ?? "high"] ?? 0;
    return curOrder >= reqOrder || stage === "high";
  });
}

export function getItemPriceForStage(item, stage) {
  if (!item) return { currency: "KRW_MAN", price: Infinity };
  if (isMlbCurrencyStage(stage)) {
    return { currency: "USD_MAN", price: Number(item.priceMlbUsdMan ?? item.priceKboManWon ?? 0) };
  }
  return { currency: "KRW_MAN", price: Number(item.priceKboManWon ?? 0) };
}

const TEMPORARY_SHOP_DURATIONS = new Set(["durability_season", "season_contract", "consumable_event"]);

function hasRemainingGearDurability(player, itemId, lease = null) {
  if (!player || !itemId) return false;
  const durMap = player.gearDurability ?? player.shopGearDurability;
  const entry = durMap && typeof durMap === "object" ? durMap[itemId] : undefined;
  if (typeof entry === "number") return entry > 0;
  if (entry && typeof entry === "object") {
    const rem = entry.remainingUses ?? entry.remaining ?? entry.durability ?? entry.current ?? entry.uses;
    if (typeof rem === "number") return rem > 0;
  }
  if (lease && typeof lease === "object") {
    const leaseRem = lease.remainingUses ?? lease.remaining ?? lease.durability;
    if (typeof leaseRem === "number") return leaseRem > 0;
  }
  return false;
}

export function expireCareerShopItems(player, { forceSeasonRoll = false } = {}) {
  if (!player || !Array.isArray(player.ownedShopItems)) return [];
  const curSeason = player.careerHistory?.length ?? 0;
  const rolledSeason = player._lastShopSeason != null && curSeason > player._lastShopSeason;
  player._lastShopSeason = curSeason;
  const forceRoll = forceSeasonRoll || rolledSeason;
  const leases = Array.isArray(player.shopItemLeases) ? player.shopItemLeases : [];
  if (leases.length === 0 && !forceRoll) return [];

  const { shopById } = getShopData();
  const expiredIds = [];
  const nextLeases = [];

  for (const lease of leases) {
    const shouldExpire = forceRoll || curSeason > (lease.boughtSeason ?? curSeason);
    if (!shouldExpire) {
      nextLeases.push(lease);
      continue;
    }
    if (lease.durationType === "durability_season" && hasRemainingGearDurability(player, lease.itemId, lease)) {
      nextLeases.push(lease);
      continue;
    }
    expiredIds.push(lease.itemId);
    if (lease.durationType === "durability_season" || lease.durationType === "season_contract") {
      for (const [statKey, delta] of Object.entries(lease.appliedBatter ?? {})) {
        if (player.batter?.[statKey] != null && delta) {
          player.batter[statKey] = +Math.max(20, player.batter[statKey] - delta).toFixed(1);
        }
      }
      for (const [statKey, delta] of Object.entries(lease.appliedPitcher ?? {})) {
        if (player.pitcher?.[statKey] != null && delta) {
          player.pitcher[statKey] = +Math.max(20, player.pitcher[statKey] - delta).toFixed(1);
        }
      }
    }
  }

  if (forceRoll) {
    // 레거시 세이브 호환: lease 메타 없이 보유 중인 기간제/이벤트 아이템도 시즌 전환 시 만료 정리 (잔여 내구도 장비는 유지)
    for (const id of player.ownedShopItems) {
      const it = shopById.get(id);
      if (!it || !TEMPORARY_SHOP_DURATIONS.has(it.durationType)) continue;
      if (it.durationType === "durability_season" && hasRemainingGearDurability(player, id)) continue;
      if (!expiredIds.includes(id)) {
        expiredIds.push(id);
      }
    }
  }

  if (expiredIds.length > 0) {
    const removeCounts = new Map();
    for (const id of expiredIds) removeCounts.set(id, (removeCounts.get(id) ?? 0) + 1);
    player.ownedShopItems = player.ownedShopItems.filter((id) => {
      const rem = removeCounts.get(id) ?? 0;
      if (rem > 0) {
        removeCounts.set(id, rem - 1);
        return false;
      }
      const it = shopById.get(id);
      if (forceRoll && it && TEMPORARY_SHOP_DURATIONS.has(it.durationType)) {
        if (it.durationType === "durability_season" && hasRemainingGearDurability(player, id)) return true;
        return false;
      }
      return true;
    });
  }
  player.shopItemLeases = nextLeases;
  return expiredIds;
}

function applyGrantedShopItem(player, item) {
  player.ownedShopItems = Array.isArray(player.ownedShopItems) ? player.ownedShopItems : [];
  player.ownedShopItems.push(item.id);

  const eff = item.effect ?? {};
  const appliedBatter = {};
  const appliedPitcher = {};
  const batStatMap = { contactBonus: "contact", powerBonus: "power", eyeBonus: "eye", speedBonus: "speed", defenseBonus: "defense" };
  const pitStatMap = { velocityBonus: "velocity", controlBonus: "control", breakingBonus: "breaking", mentalBonus: "mental" };
  for (const [bKey, statKey] of Object.entries(batStatMap)) {
    if (typeof eff[bKey] === "number" && player.batter?.[statKey] != null) {
      const cap = getPlayerStatCap(player, statKey);
      const prev = player.batter[statKey];
      const next = +Math.min(cap, Math.max(20, prev + eff[bKey])).toFixed(1);
      player.batter[statKey] = next;
      if (next !== prev) appliedBatter[statKey] = +(next - prev).toFixed(1);
    }
  }
  for (const [bKey, statKey] of Object.entries(pitStatMap)) {
    if (typeof eff[bKey] === "number" && player.pitcher?.[statKey] != null) {
      const cap = getPlayerStatCap(player, statKey);
      const prev = player.pitcher[statKey];
      const next = +Math.min(cap, Math.max(20, prev + eff[bKey])).toFixed(1);
      player.pitcher[statKey] = next;
      if (next !== prev) appliedPitcher[statKey] = +(next - prev).toFixed(1);
    }
  }
  if (TEMPORARY_SHOP_DURATIONS.has(item.durationType)) {
    player.shopItemLeases = Array.isArray(player.shopItemLeases) ? player.shopItemLeases : [];
    player.shopItemLeases.push({
      itemId: item.id,
      durationType: item.durationType,
      boughtSeason: player.careerHistory?.length ?? 0,
      appliedBatter,
      appliedPitcher,
    });
  }
  if (item.category === "gear" && item.durationType === "durability_season") {
    player.gearDurability = player.gearDurability ?? {};
    player.gearDurability[item.id] = Number(item.maxDurability ?? 40);
  }
  if (eff.clubTrustDelta) {
    player.clubTrust = Math.max(0, Math.min(100, (player.clubTrust ?? 50) + eff.clubTrustDelta));
  }
  if (eff.teamStrengthDelta && player.clubId) {
    player.clubStrengthBoosts = player.clubStrengthBoosts ?? {};
    player.clubStrengthBoosts[player.clubId] = +((player.clubStrengthBoosts[player.clubId] ?? 0) + eff.teamStrengthDelta).toFixed(2);
  }
}

export function purchaseCareerShopItem(player, itemId) {
  if (!player) return { ok: false, reason: "no_player" };
  expireCareerShopItems(player);
  const { shopById } = getShopData();
  const item = shopById.get(itemId);
  if (!item) return { ok: false, reason: "unknown_item" };

  player.ownedShopItems = Array.isArray(player.ownedShopItems) ? player.ownedShopItems : [];
  if (item.durationType !== "consumable_event" && player.ownedShopItems.includes(itemId)) {
    return { ok: false, reason: "already_owned" };
  }

  const { price, currency } = getItemPriceForStage(item, player.stage);
  const balance = Number(player.money ?? 0);
  if (balance < price) {
    return { ok: false, reason: "insufficient_money", price, currency };
  }

  player.money = +(balance - price).toFixed(1);
  applyGrantedShopItem(player, item);
  return { ok: true, item, price, currency, remainingMoney: player.money };
}

export function getUncontractedStaffBundleQuote(player) {
  if (!player) {
    return { items: [], count: 0, rawTotal: 0, discountPct: 0, discountedTotal: 0, savedAmount: 0, currency: "KRW_MAN", canAfford: false };
  }
  expireCareerShopItems(player);
  const ownedSet = new Set(player.ownedShopItems ?? []);
  const staffCatalog = getCareerShopCatalog(player.stage, "staff");
  const unowned = staffCatalog.filter((it) => !ownedSet.has(it.id));
  const currency = isMlbCurrencyStage(player.stage) ? "USD_MAN" : "KRW_MAN";
  const rawTotal = unowned.reduce((sum, it) => sum + getItemPriceForStage(it, player.stage).price, 0);
  const discountPct = unowned.length >= 2 ? 10 : 0;
  const discountedTotal = discountPct > 0 ? Math.round(rawTotal * (1 - discountPct / 100)) : rawTotal;
  const savedAmount = Math.max(0, rawTotal - discountedTotal);
  const balance = Number(player.money ?? 0);
  return {
    items: unowned,
    count: unowned.length,
    rawTotal,
    discountPct,
    discountedTotal,
    savedAmount,
    currency,
    canAfford: unowned.length > 0 && balance >= discountedTotal,
  };
}

export function purchaseUncontractedStaffBundle(player) {
  if (!player) return { ok: false, reason: "no_player" };
  const quote = getUncontractedStaffBundleQuote(player);
  if (quote.count === 0) return { ok: false, reason: "all_contracted" };
  const balance = Number(player.money ?? 0);
  if (balance < quote.discountedTotal) {
    return { ok: false, reason: "insufficient_money", price: quote.discountedTotal, currency: quote.currency };
  }
  player.money = +(balance - quote.discountedTotal).toFixed(1);
  for (const item of quote.items) {
    applyGrantedShopItem(player, item);
  }
  return {
    ok: true,
    count: quote.count,
    itemIds: quote.items.map((it) => it.id),
    paid: quote.discountedTotal,
    savedAmount: quote.savedAmount,
    discountPct: quote.discountPct,
    currency: quote.currency,
    remainingMoney: player.money,
  };
}

export function getCareerShopCartQuote(player, itemIds = []) {
  const { shopById } = getShopData();
  const currency = isMlbCurrencyStage(player?.stage) ? "USD_MAN" : "KRW_MAN";
  if (!player) {
    return { validIds: [], items: [], count: 0, totalPrice: 0, currency, canAfford: false };
  }
  expireCareerShopItems(player);
  const ownedSet = new Set(player.ownedShopItems ?? []);
  const seen = new Set();
  const items = [];
  const validIds = [];
  let totalPrice = 0;

  for (const id of itemIds) {
    if (seen.has(id)) continue;
    const item = shopById.get(id);
    if (!item) continue;
    if (item.durationType !== "consumable_event" && ownedSet.has(id)) continue;
    seen.add(id);
    validIds.push(id);
    items.push(item);
    totalPrice += getItemPriceForStage(item, player.stage).price;
  }

  return {
    validIds,
    items,
    count: items.length,
    totalPrice,
    currency,
    canAfford: items.length > 0 && Number(player.money ?? 0) >= totalPrice,
  };
}

export function purchaseCareerShopCart(player, itemIds = []) {
  if (!player) return { ok: false, reason: "no_player" };
  const quote = getCareerShopCartQuote(player, itemIds);
  if (quote.count === 0) return { ok: false, reason: "empty_cart" };
  const balance = Number(player.money ?? 0);
  if (balance < quote.totalPrice) {
    return { ok: false, reason: "insufficient_money", price: quote.totalPrice, currency: quote.currency };
  }
  player.money = +(balance - quote.totalPrice).toFixed(1);
  for (const item of quote.items) {
    applyGrantedShopItem(player, item);
  }
  return {
    ok: true,
    count: quote.count,
    itemIds: quote.validIds,
    totalPaid: quote.totalPrice,
    currency: quote.currency,
    remainingMoney: player.money,
  };
}

export function getEquippedShopBonuses(player) {
  expireCareerShopItems(player);
  const { shopById } = getShopData();
  const out = {
    contactBonus: 0,
    powerBonus: 0,
    eyeBonus: 0,
    speedBonus: 0,
    defenseBonus: 0,
    velocityBonus: 0,
    controlBonus: 0,
    breakingBonus: 0,
    mentalBonus: 0,
    weeklyStaminaRecovery: 0,
    trainEfficiencyPct: 0,
    fameGainPct: 0,
    injuryRiskMult: 1.0,
    holdoutRiskMult: 1.0,
    salaryNegotiationBonusPct: 0,
    retiredNumberScoreBonus: 0,
    redTraitCureBonusPct: 0,
  };
  const seenNonConsumable = new Set();
  for (const id of player?.ownedShopItems ?? []) {
    const item = shopById.get(id);
    if (!item?.effect) continue;
    if (item.durationType !== "consumable_event") {
      if (seenNonConsumable.has(id)) continue;
      seenNonConsumable.add(id);
    }
    const e = item.effect;
    for (const key of [
      "contactBonus", "powerBonus", "eyeBonus", "speedBonus", "defenseBonus",
      "velocityBonus", "controlBonus", "breakingBonus", "mentalBonus",
      "weeklyStaminaRecovery", "trainEfficiencyPct", "fameGainPct",
      "salaryNegotiationBonusPct", "retiredNumberScoreBonus", "redTraitCureBonusPct",
    ]) {
      if (typeof e[key] === "number") out[key] += e[key];
    }
    if (typeof e.injuryRiskMult === "number") out.injuryRiskMult *= e.injuryRiskMult;
    if (typeof e.holdoutRiskMult === "number") out.holdoutRiskMult *= e.holdoutRiskMult;
  }
  // 회차 계승 장비(1개) + 이번 회차 최초 획득 업적 장비 보너스 합산 (내구도 소모 없음)
  const trophyBonus = getTrophyGearBonuses(undefined, player);
  for (const [k, v] of Object.entries(trophyBonus)) {
    if (typeof out[k] === "number" && typeof v === "number") out[k] += v;
  }
  return out;
}

export const TRAINING_WEAR_GROUPS = {
  batting: ["bat", "guard"],
  eye_drill: ["goggles", "bat"],
  running: ["spikes"],
  fielding: ["glove", "spikes"],
  pitching: ["glove", "spikes"],
  breaking_drill: ["glove"],
  weight: ["spikes", "guard"],
  mental: [],
};

export const GAME_WEAR_GROUPS = {
  batter: ["bat", "spikes", "goggles", "guard"],
  pitcher: ["glove", "spikes"],
};

export function resolveWearGroups(context = {}) {
  if (context.kind === "game") {
    const role = context.role === "pitcher" ? "pitcher" : "batter";
    return GAME_WEAR_GROUPS[role] ?? [];
  }
  const activity = context.activity || context.trainingType || "";
  return TRAINING_WEAR_GROUPS[activity] ?? [];
}

function revertSingleGearLease(player, itemId) {
  if (!player || !Array.isArray(player.shopItemLeases)) return;
  const remaining = [];
  let reverted = false;
  for (const lease of player.shopItemLeases) {
    if (!reverted && lease.itemId === itemId) {
      reverted = true;
      for (const [statKey, delta] of Object.entries(lease.appliedBatter ?? {})) {
        if (player.batter?.[statKey] != null && delta) {
          player.batter[statKey] = +Math.max(20, player.batter[statKey] - delta).toFixed(1);
        }
      }
      for (const [statKey, delta] of Object.entries(lease.appliedPitcher ?? {})) {
        if (player.pitcher?.[statKey] != null && delta) {
          player.pitcher[statKey] = +Math.max(20, player.pitcher[statKey] - delta).toFixed(1);
        }
      }
      continue;
    }
    remaining.push(lease);
  }
  player.shopItemLeases = remaining;
}

export function getGearDurabilityStatus(player, itemId) {
  const { shopById } = getShopData();
  const item = shopById.get(itemId);
  if (!item || item.category !== "gear" || item.durationType !== "durability_season") return null;
  const max = Number(item.maxDurability ?? 40);
  const cur = player?.gearDurability?.[itemId] != null ? Number(player.gearDurability[itemId]) : max;
  return { current: Math.max(0, Math.round(cur)), max };
}

export function applyGearDurabilityWear(player, context = {}, options = {}) {
  const { autoRebuy = false } = options;
  const depleted = [];
  if (!player || !Array.isArray(player.ownedShopItems) || player.ownedShopItems.length === 0) return depleted;

  const targetGroups = new Set(resolveWearGroups(context));
  if (targetGroups.size === 0) return depleted;

  const wearAmount = Math.max(1, Number(context.wearAmount ?? 1));
  const { shopById } = getShopData();
  player.gearDurability = player.gearDurability ?? {};

  const snapshotIds = [...player.ownedShopItems];
  for (const itemId of snapshotIds) {
    const item = shopById.get(itemId);
    if (!item || item.category !== "gear" || item.durationType !== "durability_season") continue;
    if (!item.wearGroup || !targetGroups.has(item.wearGroup)) continue;

    if (typeof player.gearDurability[itemId] !== "number") {
      player.gearDurability[itemId] = Number(item.maxDurability ?? 40);
    }

    player.gearDurability[itemId] -= wearAmount;
    if (player.gearDurability[itemId] > 0) continue;

    // 내구도 0 도달 → 효과 회수 및 보유 해제
    revertSingleGearLease(player, itemId);
    player.ownedShopItems = player.ownedShopItems.filter((id) => id !== itemId);
    delete player.gearDurability[itemId];

    const { price, currency } = getItemPriceForStage(item, player.stage);
    const balance = Number(player.money ?? 0);
    let autoRebought = false;
    let insufficientMoney = balance < price;

    if (autoRebuy && !insufficientMoney) {
      const res = purchaseCareerShopItem(player, itemId);
      if (res.ok) {
        autoRebought = true;
        insufficientMoney = false;
      } else {
        insufficientMoney = true;
      }
    }

    depleted.push({
      itemId,
      nameKo: item.nameKo || itemId,
      nameEn: item.nameEn || item.nameKo || itemId,
      price,
      currency,
      autoRebought,
      insufficientMoney,
    });
  }

  return depleted;
}
