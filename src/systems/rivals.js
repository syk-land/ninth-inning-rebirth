// Named Rivals (150 archetypes) & Cross-Run Nemesis Ledger System.
// Keeps per-run rolled stats in state.rivals and cross-run grudges in regression meta.nemesisLedger.

import { getMasterDb, instantiateNamedPlayersForNewRun, localizedField } from "../data/dataLoader.js";

export function ensureRunRivals(state, rng = Math.random) {
  if (!state) return [];
  if (Array.isArray(state.rivals) && state.rivals.length >= 150) {
    return state.rivals;
  }
  const db = state.masterDb || getMasterDb();
  if (!db?.namedPlayers?.all?.length) return [];
  state.rivals = instantiateNamedPlayersForNewRun(db, rng);
  return state.rivals;
}

export function findRivalById(rivalId, state = null) {
  if (!rivalId) return null;
  if (state && Array.isArray(state.rivals)) {
    const found = state.rivals.find((r) => r.id === rivalId);
    if (found) return found;
  }
  const db = state?.masterDb || getMasterDb();
  return db?.namedPlayers?.byId?.get(rivalId) ?? null;
}

export function getNemesisEntry(meta, rivalId) {
  if (!meta?.nemesisLedger || !rivalId || Array.isArray(meta.nemesisLedger)) return null;
  return meta.nemesisLedger[rivalId] ?? null;
}

export function recordNemesisEncounter({
  meta,
  rivalId,
  rivalName = null,
  playerId = null,
  streakBrokenType = "streak",
  streakValue = 0,
  stage = "pro1",
  year = 2026,
} = {}) {
  if (!meta || !rivalId) return null;
  if (Array.isArray(meta.nemesisLedger)) {
    const converted = {};
    for (const item of meta.nemesisLedger) {
      if (item?.rivalId) converted[item.rivalId] = item;
    }
    meta.nemesisLedger = converted;
  } else if (!meta.nemesisLedger || typeof meta.nemesisLedger !== "object") {
    meta.nemesisLedger = {};
  }
  const currentRun = Number(meta?.runs ?? meta?.runCount ?? 0);
  const dbRival = findRivalById(rivalId);
  const resolvedName = rivalName || dbRival?.nameKo || dbRival?.nameEn || rivalId;
  const existing = meta.nemesisLedger[rivalId];
  if (existing) {
    existing.encounters = (existing.encounters || 0) + 1;
    existing.lastEncounterYear = year;
    existing.lastEncounterRun = currentRun;
    if (existing.firstSeenRun == null) existing.firstSeenRun = currentRun;
    existing.stage = stage;
    existing.streakBrokenType = streakBrokenType || existing.streakBrokenType;
    existing.bestStreakBroken = Math.max(existing.bestStreakBroken || 0, Number(streakValue) || 0);
    if (Boolean(existing.avenged) || (existing.avengedCount ?? 0) > 0) {
      existing.avenged = true;
      existing.pendingRevenge = false;
    } else {
      existing.pendingRevenge = true;
    }
    if (playerId) existing.lastPlayerId = playerId;
    return existing;
  }

  const created = {
    rivalId,
    rivalName: resolvedName,
    rivalNameEn: dbRival?.nameEn || resolvedName,
    encounters: 1,
    streakBrokenType,
    bestStreakBroken: Number(streakValue) || 0,
    stage,
    firstSeenYear: year,
    lastEncounterYear: year,
    firstSeenRun: currentRun,
    lastEncounterRun: currentRun,
    avenged: false,
    avengedCount: 0,
    pendingRevenge: true,
    lastPlayerId: playerId,
  };
  meta.nemesisLedger[rivalId] = created;
  return created;
}

export function getNemesisRematchLine(rival, meta, locale = "en") {
  const entry = getNemesisEntry(meta, rival?.id);
  const name = localizedField(rival, "name", locale) || entry?.rivalName || "Rival";
  const streak = entry?.bestStreakBroken || 0;

  if (locale === "ko") {
    if (rival?.nemesisLines?.onRematch) {
      return rival.nemesisLines.onRematch;
    }
    return streak > 0
      ? `${name}: "${streak}연속 기록을 멈췄던 그날의 승부, 잊지 않았겠지?"`
      : `${name}: "다시 마운드와 타석에서 만났군. 이번에도 물러서지 않겠다."`;
  }

  if (streak > 0) {
    return `${name}: "Remember when I snapped your ${streak}-streak? Let's settle this again."`;
  }
  return `${name}: "Back in the box against me? This rivalry isn't over yet."`;
}

export function getNemesisStreakBreakLine(rival, locale = "en") {
  const name = localizedField(rival, "name", locale) || "Rival";
  if (locale === "ko") {
    return rival?.nemesisLines?.onStreakBreak || `${name}: "오늘부로 네 연속 기록은 여기서 끝이다."`;
  }
  return `${name}: "Your streak stops right here against me."`;
}

export function resolveNemesisAvenged({ meta, rivalId, locale = "en", applyToMeta = true } = {}) {
  const entry = getNemesisEntry(meta, rivalId);
  const rival = findRivalById(rivalId);
  if (!entry) {
    return { avenged: false, bonusRebirthPts: 0, nemesisLine: "" };
  }

  const name = localizedField(rival, "name", locale) || entry.rivalName || "Rival";
  const koLine = rival?.nemesisLines?.onAvenged || `${name}: "완벽한 설욕이군. 다음 승부에서는 더 강해져서 돌아오마."`;
  const enLine = `${name}: "You finally got the best of me. That grudge is settled."`;
  const nemesisLine = locale === "ko" ? koLine : enLine;

  if (!entry.pendingRevenge) {
    const alreadyAvenged = Boolean(entry.avenged) || (entry.avengedCount ?? 0) > 0;
    if (alreadyAvenged) entry.avenged = true;
    return {
      avenged: alreadyAvenged,
      bonusRebirthPts: 0,
      nemesisLine,
    };
  }

  const bonusRebirthPts = 35 + Math.min(25, Math.floor((entry.bestStreakBroken || 0) / 2));
  entry.avengedCount = (entry.avengedCount || 0) + 1;
  entry.avenged = true;
  entry.pendingRevenge = false;
  if (applyToMeta) {
    if (typeof meta.balance === "number") {
      meta.balance += bonusRebirthPts;
      meta.totalEarned = (meta.totalEarned || 0) + bonusRebirthPts;
    }
    if (typeof meta.rebirthPoints === "number") {
      meta.rebirthPoints += bonusRebirthPts;
    }
  }

  return {
    avenged: true,
    bonusRebirthPts,
    nemesisLine,
  };
}

export function isCrossRunNemesisEntry(entry, meta) {
  const completedRuns = Number(meta?.runs ?? meta?.runCount ?? 0);
  if (!entry || !entry.pendingRevenge || completedRuns < 1) return false;
  return Number(entry.firstSeenRun ?? 0) < completedRuns;
}

export function countPendingNemeses(meta) {
  if (!meta?.nemesisLedger) return 0;
  return Object.values(meta.nemesisLedger).filter((e) => isCrossRunNemesisEntry(e, meta)).length;
}
