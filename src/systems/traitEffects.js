// Legacy regression trait/relic helpers PLUS 70-trait catalog matchup evaluator & seasonal progression.

import { TRAITS, relicResolvedEffect } from "../data/shopCatalog.js";
import { getMasterDb } from "../data/dataLoader.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function iterLegacyEffects(player) {
  const out = [];
  if (!player) return out;
  for (const tk of player.traits ?? []) {
    const t = TRAITS[tk];
    if (t?.effect) out.push(t.effect);
  }
  for (const r of player.relics ?? []) {
    const key = typeof r === "string" ? r : r.key;
    const lvl = typeof r === "string"
      ? (player.relicLevels?.[key] ?? 1)
      : (r.level ?? player.relicLevels?.[key] ?? 1);
    const eff = relicResolvedEffect(key, lvl);
    if (eff) out.push(eff);
  }
  return out;
}

export function effectMultiplier(player, kind) {
  let m = 1;
  for (const e of iterLegacyEffects(player)) {
    const val = e.multiplier ?? e.mult;
    if (e.kind === kind && val != null) m *= val;
  }
  return m;
}

export function effectAdd(player, kind, prop = "add") {
  let a = 0;
  for (const e of iterLegacyEffects(player)) {
    if (e.kind === kind && e[prop] != null) a += e[prop];
  }
  return a;
}

export function hasTraitFlag(player, kind) {
  for (const e of iterLegacyEffects(player)) {
    if (e.kind === kind) return true;
  }
  return false;
}

function collectTraitIds(entity, roleFilter = null) {
  if (!entity) return [];
  const raw = [
    ...(Array.isArray(entity.catalogTraits) ? entity.catalogTraits : []),
    ...(Array.isArray(entity.fixedTraits) ? entity.fixedTraits : []),
    ...(Array.isArray(entity.traits) ? entity.traits : []),
  ];
  const seen = new Set();
  const db = getMasterDb();
  for (const id of raw) {
    if (!id || seen.has(id)) continue;
    const def = db?.traits?.byId?.get(id);
    if (!def) continue;
    if (roleFilter && def.role !== "both" && def.role !== roleFilter) continue;
    seen.add(id);
  }
  return Array.from(seen);
}

export function isTraitConditionMet(condition, batter, pitcher, context = {}) {
  const runners = context.runners ?? [false, false, false];
  const inning = context.inning ?? 1;
  const leadDiff = context.leadDiff ?? 0;
  const pitchType = context.pitchType ?? "fastball";
  const pitchCount = context.pitchCount ?? context.pitcherPA ?? 0;
  const pVel = pitcher?.velocity ?? pitcher?.pitcher?.velocity ?? 50;
  const pCtl = pitcher?.control ?? pitcher?.pitcher?.control ?? 50;

  switch (condition) {
    case "always":
    case "ballInPlay":
      return true;
    case "runnersOnScoringPosition":
      return Boolean(runners[1] || runners[2]);
    case "runnersOnFirst":
      return Boolean(runners[0]);
    case "runnersOnBase":
      return Boolean(runners[0] || runners[1] || runners[2]);
    case "basesEmpty":
    case "leadoffNoRunners":
      return !runners[0] && !runners[1] && !runners[2];
    case "basesLoaded":
      return Boolean(runners[0] && runners[1] && runners[2]);
    case "inning1Only":
      return inning === 1;
    case "innings1To6":
      return inning >= 1 && inning <= 6;
    case "inning8OrLaterClose":
      return inning >= 8 && Math.abs(leadDiff) <= 3;
    case "inning9OrLaterClose":
      return inning >= 9 && Math.abs(leadDiff) <= 3;
    case "saveSituation":
      return inning >= 9 && leadDiff > 0 && leadDiff <= 3;
    case "vsLeftHandedPitcher":
      return (pitcher?.throws ?? "R") === "L";
    case "vsLeftHandedBatter":
      return (batter?.bats ?? "R") === "L";
    case "vsPowerPitcher":
      return pVel >= pCtl;
    case "vsFinessePitcher":
      return pCtl > pVel;
    case "fieldingWithRunners":
      return Boolean(runners[0] || runners[1] || runners[2]);
    case "firstPitchOfAtBat":
      return Boolean(context.isFirstPitch ?? (context.atBatIndex != null && context.atBatIndex % 3 === 0));
    case "twoStrikes":
      return Boolean(context.isTwoStrikes ?? (context.leverage >= 0.4));
    case "buntOrHitAndRun":
      return Boolean(context.isBuntAttempt);
    case "isHomeGame":
      return Boolean(context.isHomeGame);
    case "isPostseason":
      return Boolean(context.isPostseason);
    case "isPostseasonOrIntl":
      return Boolean(context.isPostseason || context.isIntl);
    case "borderlineOrChaseZone":
      return Boolean(context.isBorderline);
    case "fastballSelected":
      return pitchType === "fastball" || pitchType === "sinker" || pitchType === "cutter";
    case "splitterOrChangeup":
      return pitchType === "splitter" || pitchType === "changeup" || pitchType === "fork";
    case "sliderSelected":
      return pitchType === "slider" || pitchType === "curve";
    case "afterPitchCount70":
      return pitchCount >= 70;
    case "afterPitchCount80":
      return pitchCount >= 80;
    case "firstTimeThroughOrder":
      return (context.battersFaced ?? 0) < 9;
    case "vsNemesisRival":
      return Boolean(context.isNemesis);
    default:
      return false;
  }
}

function applySingleEffect(acc, target, value, polarity = 1) {
  if (!target || typeof value !== "number" || !Number.isFinite(value)) return;
  const v = value * polarity;
  switch (target) {
    case "contactDiff": acc.contactDiffAdd += v; break;
    case "eyeDiff": acc.eyeDiffAdd += v; break;
    case "handMatchupPenalty": acc.handPenaltyAdd += v; break;
    case "inPlayHitChance": acc.inPlayHitAddPct += v; break;
    case "hrChance": acc.hrAddPct += v; break;
    case "doubleChance": acc.doubleAddPct += v; break;
    case "tripleChance": acc.tripleAddPct += v; break;
    case "bbChance": acc.bbAddPct += v; break;
    case "kChance": acc.kAddPct += v; break;
    case "mentalEdge": acc.mentalEdgeAdd += v; break;
    case "fatiguePenalty": acc.fatiguePenaltyAdd += v; break;
    case "recoveryRate": acc.recoveryRateAddPct += v; break;
    case "injuryRisk": acc.injuryRiskAddPct += v; break;
    default: break;
  }
}

export function evaluateMatchupTraitModifiers(batter, pitcher, context = {}) {
  const acc = {
    contactDiffAdd: 0,
    eyeDiffAdd: 0,
    handPenaltyAdd: 0,
    inPlayHitAddPct: 0,
    hrAddPct: 0,
    doubleAddPct: 0,
    tripleAddPct: 0,
    bbAddPct: 0,
    kAddPct: 0,
    mentalEdgeAdd: 0,
    fatiguePenaltyAdd: 0,
    recoveryRateAddPct: 0,
    injuryRiskAddPct: 0,
    activeTraitIds: [],
  };

  const db = getMasterDb();
  if (!db?.traits?.byId) return acc;

  const batterTraitIds = collectTraitIds(batter, "batter");
  const pitcherTraitIds = collectTraitIds(pitcher, "pitcher");

  for (const [role, ids] of [["batter", batterTraitIds], ["pitcher", pitcherTraitIds]]) {
    for (const id of ids) {
      const t = db.traits.byId.get(id);
      const eff = t?.simulatorEffect;
      if (!eff) continue;
      if (!isTraitConditionMet(eff.condition, batter, pitcher, context)) continue;

      // In traits_70_catalog.json, most targets use shared plate polarity; for "both" role mentalEdge
      // a batter's nemesis_slayer gives offensive contact boost instead of pitching edge.
      if (t.role === "both" && role === "batter" && eff.target === "mentalEdge") {
        acc.contactDiffAdd += (eff.value ?? 0) * 0.6;
        acc.inPlayHitAddPct += (eff.value ?? 0) * 0.25;
      } else {
        applySingleEffect(acc, eff.target, eff.value, 1);
      }

      if (eff.secondaryTarget && eff.secondaryValue != null) {
        applySingleEffect(acc, eff.secondaryTarget, eff.secondaryValue, 1);
      }
      acc.activeTraitIds.push(id);
    }
  }

  acc.contactDiffAdd = clamp(acc.contactDiffAdd, -25, 25);
  acc.eyeDiffAdd = clamp(acc.eyeDiffAdd, -25, 25);
  acc.handPenaltyAdd = clamp(acc.handPenaltyAdd, -15, 15);
  acc.inPlayHitAddPct = clamp(acc.inPlayHitAddPct, -18, 18);
  acc.hrAddPct = clamp(acc.hrAddPct, -8, 10);
  acc.doubleAddPct = clamp(acc.doubleAddPct, -8, 10);
  acc.tripleAddPct = clamp(acc.tripleAddPct, -4, 6);
  acc.bbAddPct = clamp(acc.bbAddPct, -8, 12);
  acc.kAddPct = clamp(acc.kAddPct, -12, 14);
  acc.mentalEdgeAdd = clamp(acc.mentalEdgeAdd, -25, 25);
  acc.fatiguePenaltyAdd = clamp(acc.fatiguePenaltyAdd, -18, 18);

  return acc;
}

export function evaluateSeasonTraitProgression(player, seasonSummary = {}) {
  const result = { acquired: [], upgraded: [], downgraded: [], cured: [] };
  if (!player) return result;
  const db = getMasterDb();
  if (!db?.traits?.byId) return result;

  if (!Array.isArray(player.catalogTraits)) player.catalogTraits = [];
  const has = (id) => player.catalogTraits.includes(id);
  const add = (id) => {
    if (id && !has(id) && db.traits.byId.has(id)) {
      player.catalogTraits.push(id);
      return true;
    }
    return false;
  };
  const remove = (id) => {
    const idx = player.catalogTraits.indexOf(id);
    if (idx >= 0) {
      player.catalogTraits.splice(idx, 1);
      return true;
    }
    return false;
  };
  const swap = (oldId, newId, bucket) => {
    if (has(oldId) && newId && db.traits.byId.has(newId)) {
      remove(oldId);
      add(newId);
      bucket.push({ from: oldId, to: newId });
      return true;
    }
    return false;
  };

  const s = seasonSummary || {};
  const avg = Number(s.avg ?? 0);
  const pa = Number(s.pa ?? 0);
  const hr = Number(s.hr ?? 0);
  const sb = Number(s.sb ?? 0);
  const rispAvg = Number(s.rispAvg ?? avg);
  const rispPa = Number(s.rispPa ?? Math.round(pa * 0.25));
  const ip = Number(s.ip ?? 0);
  const era = Number(s.era ?? 9.99);
  const k9 = Number(s.k9 ?? 0);
  const bb9 = Number(s.bb9 ?? 9.9);
  const wins = Number(s.wins ?? 0);
  const saves = Number(s.saves ?? 0);

  // Acquisitions
  if (rispPa >= 25 && rispAvg >= 0.34 && add("clutch_hitter_blue")) result.acquired.push("clutch_hitter_blue");
  if (pa >= 180 && hr >= 22 && add("power_hitter_blue")) result.acquired.push("power_hitter_blue");
  if (pa >= 180 && avg >= 0.335 && add("spray_hitter_blue")) result.acquired.push("spray_hitter_blue");
  if (sb >= 20 && add("gap_runner_blue")) result.acquired.push("gap_runner_blue");
  if (ip >= 80 && k9 >= 9.2 && add("k_machine")) result.acquired.push("k_machine");
  if (ip >= 150 && era <= 3.1 && add("inning_eater_blue")) result.acquired.push("inning_eater_blue");
  if (saves >= 20 && era <= 2.75 && add("untouchable_ninth")) result.acquired.push("untouchable_ninth");

  // Upgrades (blue -> gold)
  if ((rispAvg >= 0.365 || (avg >= 0.345 && pa >= 320)) && has("clutch_hitter_blue")) {
    swap("clutch_hitter_blue", "clutch_god_gold", result.upgraded);
  }
  if (hr >= 35 && has("power_hitter_blue")) swap("power_hitter_blue", "arch_emperor_gold", result.upgraded);
  if (avg >= 0.355 && has("spray_hitter_blue")) swap("spray_hitter_blue", "hit_maestro_gold", result.upgraded);
  if (ip >= 130 && k9 >= 10.5 && has("k_machine")) swap("k_machine", "grim_reaper_k_gold", result.upgraded);
  if (wins >= 15 && era <= 2.35 && has("inning_eater_blue")) swap("inning_eater_blue", "iron_cy_young_gold", result.upgraded);

  // Red trait acquisitions / downgrades on severe slump
  if (pa >= 200 && avg > 0 && avg < 0.215 && add("choker_red")) result.downgraded.push({ from: null, to: "choker_red" });
  if (ip >= 60 && bb9 >= 5.2 && add("walk_risk")) result.downgraded.push({ from: null, to: "walk_risk" });

  // Red trait cures
  if (has("walk_risk") && ip >= 40 && bb9 <= 2.5 && remove("walk_risk")) result.cured.push("walk_risk");
  if (has("choker_red") && rispAvg >= 0.31 && remove("choker_red")) result.cured.push("choker_red");
  if (has("k_prone_red") && pa >= 150 && (Number(s.kRate ?? 0.25) <= 0.14) && remove("k_prone_red")) result.cured.push("k_prone_red");
  if (has("free_swinger_red") && pa >= 150 && (Number(s.walkRate ?? 0) >= 0.11) && remove("free_swinger_red")) result.cured.push("free_swinger_red");
  if (has("dp_machine_red") && (player.batter?.speed ?? 0) >= 160 && remove("dp_machine_red")) result.cured.push("dp_machine_red");
  if (has("stamina_drain_red") && (player.pitcher?.stamina ?? 0) >= 175 && remove("stamina_drain_red")) result.cured.push("stamina_drain_red");
  if (has("glass_body") && !player.injury && (ip >= 90 || pa >= 300) && remove("glass_body")) result.cured.push("glass_body");

  return result;
}
