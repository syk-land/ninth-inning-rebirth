// Annual Salary Evaluation, 3-Stance Negotiation, & 40-Item Career Cash Shop.

import { getMasterDb } from "../data/dataLoader.js";
import { getClubById } from "../data/teams.js";

const STAGE_ORDER = {
  high: 0,
  univ: 1,
  pro2: 2,
  sangmu: 2,
  pro1: 3,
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

export function purchaseCareerShopItem(player, itemId) {
  if (!player) return { ok: false, reason: "no_player" };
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
  player.ownedShopItems.push(itemId);

  const eff = item.effect ?? {};
  const batStatMap = { contactBonus: "contact", powerBonus: "power", eyeBonus: "eye", speedBonus: "speed", defenseBonus: "defense" };
  const pitStatMap = { velocityBonus: "velocity", controlBonus: "control", breakingBonus: "breaking", mentalBonus: "mental" };
  for (const [bKey, statKey] of Object.entries(batStatMap)) {
    if (typeof eff[bKey] === "number" && player.batter?.[statKey] != null) {
      player.batter[statKey] = +Math.min(450, Math.max(20, player.batter[statKey] + eff[bKey])).toFixed(1);
    }
  }
  for (const [bKey, statKey] of Object.entries(pitStatMap)) {
    if (typeof eff[bKey] === "number" && player.pitcher?.[statKey] != null) {
      player.pitcher[statKey] = +Math.min(450, Math.max(20, player.pitcher[statKey] + eff[bKey])).toFixed(1);
    }
  }
  if (eff.clubTrustDelta) {
    player.clubTrust = Math.max(0, Math.min(100, (player.clubTrust ?? 50) + eff.clubTrustDelta));
  }
  if (eff.teamStrengthDelta && player.clubId) {
    player.clubStrengthBoosts = player.clubStrengthBoosts ?? {};
    player.clubStrengthBoosts[player.clubId] = +((player.clubStrengthBoosts[player.clubId] ?? 0) + eff.teamStrengthDelta).toFixed(2);
  }
  return { ok: true, item, price, currency, remainingMoney: player.money };
}

export function getEquippedShopBonuses(player) {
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
  return out;
}
