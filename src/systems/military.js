// 2025-2026 KBO Military Engine: Sangmu Phoenix competitive selection,
// early voluntary enlistment (19-26), active-duty weight bulk-up, 18-month July return,
// and strict exclusion of military service time from KBO FA registration days.

import { state, pushLog, pushToast } from "../state.js";
import { t, getLocale } from "../i18n/index.js";
import { BATTER_STATS, PITCHER_STATS, getPlayerStatCap, addFame, nationalTeamRating } from "./player.js";
import { captureSeasonStartSnapshot } from "./career.js";
import { createLeague } from "./league.js";
import { createSeason, captureSeasonClubRecord, settleSeasonRecord } from "./week.js";
import { resetGameDateForNewSeason } from "./tick.js";
import { getClubById } from "../data/teams.js";
import { localizedField } from "../data/dataLoader.js";

export const MILITARY_STATE = {
  UNSERVED: "unserved",
  APPLIED_SANGMU: "applied",
  SERVING_SANGMU: "sangmu",
  SERVING_ACTIVE: "active",
  SERVING_SOCIAL: "social",
  EXEMPT: "exempt",
  DISCHARGED: "discharged",
};

const MILITARY_AGE = 27;

export const MILITARY_OPTIONS = {
  sangmu: {
    statMult: 1.01,
    fameDelta: 6,
    mentalDelta: 6,
    staminaDelta: 4,
    serviceMonths: 18,
    returnMonth: 7,
  },
  active_bulk: {
    statMult: 0.94,
    powerAdd: 10,
    velocityAdd: 8,
    staminaAdd: 8,
    fameDelta: 2,
    mentalDelta: 6,
    serviceMonths: 18,
    returnMonth: 7,
  },
  public_service: {
    statMult: 0.93,
    fameDelta: -4,
    mentalDelta: 3,
    serviceMonths: 21,
    returnMonth: 9,
  },
};

export function calcSangmuPassProb(player) {
  if (!player) return 0.25;
  const nt = nationalTeamRating(player);
  const agePenalty = player.age >= 26 ? -0.10 : player.age <= 21 ? 0.08 : 0.0;
  const raw = 0.22 + (nt - 105) * 0.008 + agePenalty;
  return Math.max(0.15, Math.min(0.95, +raw.toFixed(3)));
}

export function assessMilitaryEligibility(player) {
  if (!player || player.militaryDone) {
    return { eligible: false, mandatory: false, canVolunteer: false, sangmuPassProb: 0 };
  }
  const inKbo = player.stage === "pro1" || player.stage === "pro2";
  if (!inKbo) {
    return { eligible: false, mandatory: false, canVolunteer: false, sangmuPassProb: 0 };
  }
  if (player.militaryExempt) {
    return { eligible: false, mandatory: false, canVolunteer: false, exempt: true, sangmuPassProb: 0 };
  }
  const mandatory = (player.age ?? 0) >= MILITARY_AGE;
  const canVolunteer = (player.age ?? 0) >= 19 && (player.age ?? 0) < MILITARY_AGE;
  return {
    eligible: mandatory || canVolunteer,
    mandatory,
    canVolunteer,
    sangmuPassProb: calcSangmuPassProb(player),
  };
}

// Default 1-arg call returns boolean for end-of-season mandatory trigger at age >= 27.
export function checkMilitaryTrigger(player, opts = {}) {
  if (!player || player.militaryDone) return opts.allowEarlyVolunteer ? { eligible: false, mandatory: false } : false;
  if (player.stage !== "pro1" && player.stage !== "pro2") {
    return opts.allowEarlyVolunteer ? { eligible: false, mandatory: false } : false;
  }
  if (player.militaryExempt) {
    player.militaryDone = true;
    player.militaryState = MILITARY_STATE.EXEMPT;
    const reason = t("military.reason." + player.militaryExempt.reason);
    pushToast(t("military.exempt", { reason }), "good");
    pushLog({ msg: t("military.exempt", { reason }), kind: "good" });
    return opts.allowEarlyVolunteer ? { eligible: false, mandatory: false, exempt: true } : false;
  }
  const info = assessMilitaryEligibility(player);
  if (opts.allowEarlyVolunteer) return info;
  return info.mandatory;
}

export function applyMilitaryService(player, optionKey, opts = {}) {
  const opt = MILITARY_OPTIONS[optionKey];
  if (!opt || !player) return null;
  player.militaryAttemptedThisSeason = true;

  const rng = opts.rng ?? Math.random;
  if (optionKey === "sangmu") {
    const passProb = calcSangmuPassProb(player);
    const passed = opts.forcePass === true ? true : rng() < passProb;
    if (!passed && (player.age ?? 0) < MILITARY_AGE && !opts.forceFallbackActive) {
      player.militaryState = MILITARY_STATE.UNSERVED;
      return { option: "sangmu", passed: false, deferred: true, passProb };
    }
  }

  player.careerHistory ??= [];
  const playableSangmu = optionKey === "sangmu" && state.player === player && Boolean(state.season && state.league);
  if (playableSangmu && opts.midSeason) {
    settleSeasonRecord(player, captureSeasonClubRecord(player, state.league));
  }

  const STAT_MIN = 20;
  for (const s of BATTER_STATS) {
    if (player.batter[s] === undefined) continue;
    const cap = getPlayerStatCap(player, s);
    let val = player.batter[s] * opt.statMult;
    if (optionKey === "active_bulk" && s === "power") val = player.batter[s] + opt.powerAdd;
    player.batter[s] = +Math.max(STAT_MIN, Math.min(cap, val)).toFixed(1);
  }
  for (const s of PITCHER_STATS) {
    if (player.pitcher[s] === undefined) continue;
    const cap = getPlayerStatCap(player, s);
    let val = player.pitcher[s] * opt.statMult;
    if (optionKey === "active_bulk") {
      if (s === "velocity") val = player.pitcher[s] + opt.velocityAdd;
      else if (s === "stamina") val = player.pitcher[s] + opt.staminaAdd;
    }
    if (s === "mental" && opt.mentalDelta) val += opt.mentalDelta;
    if (s === "stamina" && opt.staminaDelta) val += opt.staminaDelta;
    player.pitcher[s] = +Math.max(STAT_MIN, Math.min(cap, val)).toFixed(1);
  }

  addFame(player, opt.fameDelta);

  const seasonsSkipped = 1; // 18개월 복무: 익년 풀시즌 + 내후년 7월 후반기 복귀
  if (optionKey === "sangmu") {
    player.preMilitaryClubId = player.clubId ?? player.favoriteClubId ?? null;
    player.preMilitaryTeamName = player.teamName ?? null;
    player.preMilitaryStage = player.stage ?? "pro2";
  }

  player.careerHistory.push({
    age: player.age,
    grade: player.grade,
    stage: optionKey === "sangmu" ? "sangmu" : "military",
    teamName: t("military.option." + optionKey),
    overall: 0,
    stats: {},
    teamRecord: null,
    standings: [],
    military: true,
    optionKey,
  });

  // 군 보류 기간은 KBO FA 등록일수(kboQualifiedSeasons)에 절대 가산하지 않는다.
  player.militaryDone = true;
  player.militaryBranch = optionKey;
  player.militaryReturnMonth = opt.returnMonth;
  if (opts.midSeason && !playableSangmu) {
    player._skipEndOfSeasonCredit = true;
  }
  player.militaryRecord = {
    option: optionKey,
    startYear: state.gameDate?.year ?? null,
    seasons: seasonsSkipped,
    returnMonth: opt.returnMonth,
  };

  if (playableSangmu) {
    const sangmuClub = getClubById("sangmu_phoenix");
    const sangmuName = sangmuClub ? localizedField(sangmuClub, "name", getLocale()) : t("military.option.sangmu");
    player.stage = "sangmu";
    player.clubId = "sangmu_phoenix";
    player.teamName = sangmuName;
    player.militaryState = MILITARY_STATE.SERVING_SANGMU;
    if (opts.midSeason) {
      player.age += seasonsSkipped;
      player.grade += seasonsSkipped;
      resetGameDateForNewSeason(state.gameDate);
      state.league = createLeague("sangmu", player.teamName, { player });
      state.season = createSeason("sangmu");
      state.offseason = null;
      state.pendingClutch = null;
      captureSeasonStartSnapshot();
    } else {
      player._enteringSangmuSeason = true;
    }
  } else {
    player.age += seasonsSkipped;
    player.grade += seasonsSkipped;
    player.militaryState = MILITARY_STATE.DISCHARGED;
  }

  pushLog({
    msg: t("military.completed", { option: t("military.option." + optionKey) }),
    kind: "info",
  });
  return {
    option: optionKey,
    passed: true,
    seasons: seasonsSkipped,
    returnMonth: opt.returnMonth,
    returnWeek: 10,
  };
}
