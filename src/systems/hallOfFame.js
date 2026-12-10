// Hall of Fame, Club Retired Number Plaques, Same-Number Succession & 20 Legacy Mentor Events

import { getMasterDb } from "../data/dataLoader.js";
import { BATTER_STATS, PITCHER_STATS, getPlayerStatCap, addFame } from "./player.js";
import { getEquippedShopBonuses } from "./economy.js";

export function computeHallOfFameScore(player) {
  const cs = player.careerStats ?? {};
  const ss = player.seasonStats ?? {};
  const combine = (k) => (cs[k] ?? 0) + (ss[k] ?? 0);

  const breakdown = {};
  breakdown.hits = Math.floor(combine("h") / 30);
  breakdown.hr = Math.floor(combine("hr") / 3);
  breakdown.rbi = Math.floor(combine("rbi") / 50);
  breakdown.sb = Math.floor(combine("sb") / 30);
  breakdown.wins = Math.floor(combine("w") / 2);
  breakdown.k = Math.floor(combine("pK") / 10);
  breakdown.sv = Math.floor(combine("sv") / 5);

  // 기록 점수 = max(타격, 투구) + 0.35 × min(타격, 투구).
  // 세부 항목에도 같은 배율을 적용해 표시 점수의 합이 총점과 일치하게 한다.
  const battingKeys = ["hits", "hr", "rbi", "sb"];
  const pitchingKeys = ["wins", "k", "sv"];
  const batting = battingKeys.reduce((sum, key) => sum + breakdown[key], 0);
  const pitching = pitchingKeys.reduce((sum, key) => sum + breakdown[key], 0);
  for (const key of batting < pitching ? battingKeys : pitchingKeys) {
    breakdown[key] = +(breakdown[key] * 0.35).toFixed(2);
  }

  const championships = player.championships ?? [];
  breakdown.championships = championships.length * 30;

  const tHistory = player.tournamentHistory ?? [];
  const tChampions = tHistory.filter((r) => r.result === "champion").length;
  breakdown.tournamentChampions = tChampions * 5;

  const awards = player.awards ?? [];
  let awardScore = 0;
  for (const a of awards) {
    if (a.key === "mvp" || a.key === "twoWayMvp") awardScore += 50;
    else if (a.key === "rookieOfYear") awardScore += 30;
    else awardScore += 10;
  }
  breakdown.awards = awardScore;

  const milestones = player.milestones ?? [];
  let milestoneScore = 0;
  for (const m of milestones) {
    if (m.key === "perfectGame") milestoneScore += 20;
    else if (m.key === "noHitter") milestoneScore += 10;
    else if (m.key === "cycling") milestoneScore += 5;
  }
  breakdown.milestones = milestoneScore;

  const total = +Object.values(breakdown).reduce((a, b) => a + b, 0).toFixed(2);
  return { total, breakdown };
}

export function hofRank(score) {
  if (score >= 300) return "hof";
  if (score >= 200) return "retiredJersey";
  return "regular";
}

export function checkClubRetiredNumberEligibility(player, clubHistory = null, meta = null) {
  const clubId = player?.clubId || player?.favoriteClubId;
  if (!clubId) {
    return { eligible: false, leagueType: "kbo", contributionScore: 0, bonusPts: 0 };
  }
  const hist = Array.isArray(clubHistory) ? clubHistory : (player.careerHistory ?? []);
  const isMlb = String(clubId).startsWith("mlb_") || player.stage === "mlb";
  const isNpb = String(clubId).startsWith("npb_") || player.stage === "npb" || player.stage === "npb2";
  const leagueType = isMlb ? "mlb" : isNpb ? "npb" : "kbo";

  const matchingSeasons = hist.filter((h) => {
    if (h.clubId) return h.clubId === clubId;
    const clubName = player.teamName;
    const expectedStage = isMlb ? "mlb" : isNpb ? "npb" : "pro1";
    return h.stage === expectedStage && (!clubName || h.teamName === clubName);
  });
  const clubSeasons = matchingSeasons.length;
  const clubWarTotal = matchingSeasons.reduce((acc, s) => acc + Number(s.war ?? 3.5), 0);
  const championships = (player.championships ?? []).filter((c) => {
    if (isMlb) return c.stage === "mlb";
    if (isNpb) return c.stage === "npb";
    return c.stage !== "mlb" && c.stage !== "npb";
  });
  const awards = player.awards ?? [];
  const mvps = awards.filter((a) => /mvp|cy|acetrophy/i.test(String(a.key ?? a))).length;
  const ggs = awards.filter((a) => /golden|gold/i.test(String(a.key ?? a))).length;
  const philanthropy = Number(player.philanthropyRetiredBonus ?? 0)
    + Number(getEquippedShopBonuses(player).retiredNumberScoreBonus ?? 0);

  if (leagueType === "mlb") {
    const contributionScore = +(clubSeasons * 12 + clubWarTotal * 5.0 + championships.length * 60 + mvps * 50).toFixed(1);
    const hasMajor = championships.length >= 1 || mvps >= 3;
    const eligible = clubSeasons >= 7 && contributionScore >= 310 && hasMajor;
    return {
      eligible,
      leagueType,
      clubId,
      contributionScore,
      bonusPts: eligible ? 350 : 0,
    };
  }

  if (leagueType === "npb") {
    const contributionScore = +(clubSeasons * 11 + clubWarTotal * 4.5 + championships.length * 50 + mvps * 45 + ggs * 18 + philanthropy).toFixed(1);
    const hasMajor = championships.length >= 1 || (mvps + ggs) >= 3;
    const eligible = clubSeasons >= 7 && contributionScore >= 285 && hasMajor;
    return {
      eligible,
      leagueType,
      clubId,
      contributionScore,
      bonusPts: eligible ? 240 : 0,
    };
  }

  const returnBonus = Number(player.kboReturnHofBonus ?? 0);
  const contributionScore = +(clubSeasons * 10 + clubWarTotal * 4.2 + championships.length * 45 + mvps * 40 + ggs * 18 + philanthropy + returnBonus).toFixed(1);
  const hasMajor = championships.length >= 1 || (mvps + ggs) >= 3;
  const eligible = clubSeasons >= 8 && contributionScore >= 260 && hasMajor;
  return {
    eligible,
    leagueType,
    clubId,
    contributionScore,
    bonusPts: eligible ? 180 : 0,
  };
}

export function inductClubRetiredNumber(player, clubHistory = null, meta = {}, opts = {}) {
  const res = checkClubRetiredNumberEligibility(player, clubHistory, meta);
  const hofScore = Number(opts?.hofScore ?? 0);
  const qualifiedByHof = hofScore >= 200 && Boolean(res.clubId);
  if (!res.eligible && !qualifiedByHof) {
    return { inducted: false, ...res, plaque: null };
  }
  if (!meta.hallOfRecords || typeof meta.hallOfRecords !== "object") {
    meta.hallOfRecords = {};
  }
  if (!meta.hallOfRecords[res.clubId]) {
    meta.hallOfRecords[res.clubId] = { retiredNumbers: [], championships: 0 };
  }
  const bucket = meta.hallOfRecords[res.clubId].retiredNumbers;
  const num = Number(player.jerseyNumber ?? 7);
  const existing = bucket.find((r) => Number(r.jerseyNumber) === num && r.playerName === player.name);
  if (existing) {
    return { inducted: true, ...res, plaque: existing, duplicate: true };
  }

  const plaque = {
    runNumber: Number(meta?.runs ?? meta?.runCount ?? 1),
    playerName: player.name,
    jerseyNumber: num,
    role: player.role || (player.archetype === "fireballer" || player.archetype === "finesse_pit" ? "pitcher" : "batter"),
    archetype: player.archetype || "two_way",
    careerWar: +((clubHistory ?? player.careerHistory ?? []).reduce((a, s) => a + Number(s.war ?? 3.5), 0)).toFixed(1),
    championships: (player.championships ?? []).length,
    signatureTraitId: (player.catalogTraits ?? []).find((id) => id.includes("gold")) || "clutch_god_gold",
    baseBlueTraitId: (player.catalogTraits ?? []).find((id) => id.includes("blue")) || "clutch_hitter_blue",
    primaryPitchKey: player.primaryPitchKey || "fastball",
    inductedYear: player.retiredYear || 2038,
  };
  bucket.push(plaque);
  meta.hallOfRecords[res.clubId].championships = bucket.reduce(
    (sum, p) => sum + Number(p?.championships ?? 0),
    0
  );
  player.isRetiredNumberInducted = true;
  return { inducted: true, ...res, plaque, duplicate: false };
}

export function checkSameNumberSuccession(player, meta) {
  const clubId = player?.clubId || player?.favoriteClubId;
  const num = Number(player?.jerseyNumber ?? -1);
  if (!clubId || num < 0) return null;
  const plaques = meta?.hallOfRecords?.[clubId]?.retiredNumbers ?? [];
  return plaques.find((p) => Number(p.jerseyNumber) === num) ?? null;
}

export function applySameNumberSuccession(player, plaque) {
  if (!player || !plaque) return null;
  const effect = {
    initialClubTrustBonus: 15,
    initialFameBonus: 25,
    mediaExpectationPressure: 1.15,
    unlockSpecialMentorChain: true,
    pastPlayerName: plaque.playerName,
    jerseyNumber: plaque.jerseyNumber,
  };
  player.succeededPlaque = plaque;
  player.mediaExpectationPressure = 1.15;
  player.unlockSpecialMentorChain = true;
  addFame(player, effect.initialFameBonus);
  return effect;
}

export function pickLegacyMentorEvent(player, meta = {}, rng = Math.random) {
  const db = getMasterDb();
  const events = db?.legacy?.legacyMentorEvents ?? [];
  if (events.length === 0) return null;
  const playthrough = meta?.runs != null ? Number(meta.runs) + 1 : Number(meta?.runCount ?? 1);
  if (playthrough < 2) return null;
  const stage = player?.stage || "high";
  let pool = events.filter((ev) => playthrough >= (ev.minRunCount ?? 2) && (!ev.triggerStage || ev.triggerStage === stage));
  if (pool.length === 0) {
    pool = events.filter((ev) => playthrough >= (ev.minRunCount ?? 2));
  }
  if (pool.length === 0) return null;
  return pool[Math.floor(rng() * pool.length)];
}

export function applyLegacyMentorEvent(player, ev) {
  if (!player || !ev) return { applied: false, statChanges: {} };
  const statChanges = {};
  if (ev.statDeltas && typeof ev.statDeltas === "object") {
    for (const [stat, delta] of Object.entries(ev.statDeltas)) {
      const grp = BATTER_STATS.includes(stat) ? "batter" : PITCHER_STATS.includes(stat) ? "pitcher" : null;
      if (!grp || player[grp]?.[stat] == null) continue;
      const cap = getPlayerStatCap(player, stat);
      const before = Number(player[grp][stat]);
      const after = Math.min(cap, Math.max(20, before + Number(delta)));
      player[grp][stat] = +after.toFixed(1);
      statChanges[stat] = +(after - before).toFixed(1);
    }
  }
  if (ev.grantedTraitId) {
    if (!Array.isArray(player.catalogTraits)) player.catalogTraits = [];
    if (!player.catalogTraits.includes(ev.grantedTraitId)) {
      player.catalogTraits.push(ev.grantedTraitId);
    }
  }
  return { applied: true, statChanges, grantedTraitId: ev.grantedTraitId ?? null };
}
