// 커리어 분기 (Phase 1: 고교 1→2→3 학년만 처리)
// Phase 3에서 드래프트/콜업/해외진출 확장

import { state, pushLog, pushToast } from "../state.js";
import { createLeague, ageUpLeague, getPlayerTeam } from "./league.js";
import { createSeason, captureSeasonClubRecord, creditKboSeasonRegistration } from "./week.js";
import { getTeamPool, getClubById, findClubByTeamName } from "../data/teams.js";
import { localizedField } from "../data/dataLoader.js";
import { t, getLocale } from "../i18n/index.js";
import { resetGameDateForNewSeason } from "./tick.js";
import { overallScore, addFame, nationalTeamRating } from "./player.js";
import { effectAdd } from "./traitEffects.js";
import { classifyFaGrade, offerPreFaMultiYearExtension, calcPostingFeeUsdMan } from "./faAndPosting.js";
import { convertPlayerCurrencyOnStageChange } from "./economy.js";
import { recordVisitedClub } from "./regression.js";
import { checkSameNumberSuccession, applySameNumberSuccession } from "./hallOfFame.js";

function tryApplySameNumberSuccession(player) {
  if (!player || player.succeededPlaque) return null;
  const heirPlaque = checkSameNumberSuccession(player, state.regression);
  if (!heirPlaque) return null;
  const effect = applySameNumberSuccession(player, heirPlaque);
  const msg = t("v2.successHeir", { num: player.jerseyNumber });
  pushLog({ msg, kind: "good" });
  pushToast(msg, "good");
  return effect;
}

export const REGION_SCHOOL_MAP = {
  seoul:            { labelKo: "서울",      labelEn: "Seoul",                 schoolIds: ["hs_seoul_01", "hs_seoul_02", "hs_seoul_03", "hs_seoul_04"], proTeamIds: ["kbo_seoul_jamsil_red", "kbo_seoul_jamsil_navy", "kbo_gocheok"] },
  gyeonggi_incheon: { labelKo: "인천·경기", labelEn: "Incheon / Gyeonggi",    schoolIds: ["hs_gyeonggi_01", "hs_gyeonggi_02", "hs_gyeonggi_03"], proTeamIds: ["kbo_incheon", "kbo_suwon"] },
  chungcheong:      { labelKo: "대전·충청", labelEn: "Daejeon / Chungcheong", schoolIds: ["hs_chungcheong_01", "hs_chungcheong_02"], proTeamIds: ["kbo_daejeon"] },
  honam:            { labelKo: "광주·호남", labelEn: "Gwangju / Honam",       schoolIds: ["hs_honam_01", "hs_honam_02"], proTeamIds: ["kbo_gwangju"] },
  daegu:            { labelKo: "대구·경북", labelEn: "Daegu / Gyeongbuk",     schoolIds: ["hs_yeongnam_03"], proTeamIds: ["kbo_daegu"] },
  busan_gyeongnam:  { labelKo: "부산·경남", labelEn: "Busan / Gyeongnam",     schoolIds: ["hs_yeongnam_01", "hs_yeongnam_02", "hs_yeongnam_04"], proTeamIds: ["kbo_busan", "kbo_changwon"] },
  gangwon:          { labelKo: "강원",      labelEn: "Gangwon",               schoolIds: ["hs_gangwon_01"], proTeamIds: ["kbo_seoul_jamsil_red", "kbo_seoul_jamsil_navy", "kbo_gocheok"] },
};

export function regionForClub(clubId) {
  for (const [key, info] of Object.entries(REGION_SCHOOL_MAP)) {
    if (info.proTeamIds?.includes(clubId)) return key;
  }
  return "seoul";
}

export function pickWeeklyChallengeSchool(cityKo, region, schoolPool, rng) {
  const schoolIds = REGION_SCHOOL_MAP[region]?.schoolIds;
  if (!cityKo || !schoolIds) return null;

  // The Korean team pool exposes each school's cityKo as region.
  const localSchools = schoolPool.filter((school) => school.region === cityKo && schoolIds.includes(school.clubId));
  if (localSchools.length === 0) return null;

  return localSchools[Math.floor(rng() * localSchools.length)].clubId;
}

const REGION_KEY_ALIASES = {
  busan: "busan_gyeongnam",
  gyeongnam: "busan_gyeongnam",
  changwon: "busan_gyeongnam",
  incheon: "gyeonggi_incheon",
  gyeonggi: "gyeonggi_incheon",
  suwon: "gyeonggi_incheon",
  daejeon: "chungcheong",
  gwangju: "honam",
};

export function getRegionProTeamIds(region) {
  if (!region || typeof region !== "string") return [];
  const key = REGION_SCHOOL_MAP[region] ? region : REGION_KEY_ALIASES[region];
  const entry = key ? REGION_SCHOOL_MAP[key] : null;
  return Array.isArray(entry?.proTeamIds) ? entry.proTeamIds : [];
}

export function startHighSchoolCareer(playerName, talent, schoolName, rng = Math.random) {
  // 학교가 명시 안되면 거주지(region) 기반 고교 풀 우선, 없으면 전체 고교 풀에서 무작위 배정
  const pool = getTeamPool("high", getLocale());
  let picked = pool.find((tm) => tm.name === schoolName || tm.clubId === schoolName);
  if (!picked && state.player?.region && REGION_SCHOOL_MAP[state.player.region]) {
    const allowed = new Set(REGION_SCHOOL_MAP[state.player.region].schoolIds);
    const regionPool = pool.filter((tm) => allowed.has(tm.clubId));
    if (regionPool.length > 0) {
      picked = regionPool[Math.floor(rng() * regionPool.length)];
    }
  }
  if (!picked && pool.length > 0) {
    picked = pool[Math.floor(rng() * pool.length)];
  }
  state.player.teamName = picked?.name ?? schoolName;
  state.player.clubId = picked?.clubId ?? null;
  if (state.player.clubId) recordVisitedClub(state.player.clubId);
  state.player.stage = "high";
  state.league = createLeague("high", state.player.teamName, { player: state.player });
  state.season = createSeason("high");
  captureSeasonStartSnapshot();
  pushLog({ msg: t("log.careerStart", { school: state.player.teamName }), kind: "good" });
}

// 시즌 종료 후 다음 시즌 시작 (Phase 1: 고교 내에서만)
// 호출 시점: advanceToNextSeason() 직후 (player.grade는 이미 +1 된 상태)
export function transitionAfterSeason() {
  const { player } = state;
  if (player?.clubId) recordVisitedClub(player.clubId);

  // 3학년 시즌까지 끝난 후엔 ageUp으로 grade=4가 됨 → 진로 선택 대기
  if (player.stage === "high" && player.grade > 3) {
    pushLog({ msg: t("log.graduation"), kind: "info" });
    state.season.finished = true;
    state.career = { awaitingPath: true };
    return { awaitingPath: true };
  }

  // 대학 4학년 시즌까지 끝난 후엔 졸업 → 다시 진로 선택 (프로/실업)
  if (player.stage === "univ" && player.grade > 4) {
    pushLog({ msg: t("log.graduation"), kind: "info" });
    state.season.finished = true;
    state.career = { awaitingPath: true, fromStage: "univ" };
    return { awaitingPath: true };
  }

  // 상무 피닉스 실전 시즌 입대 진입
  if (player._enteringSangmuSeason) {
    delete player._enteringSangmuSeason;
    resetGameDateForNewSeason(state.gameDate);
    state.league = createLeague("sangmu", player.teamName, { player });
    state.season = createSeason("sangmu");
    captureSeasonStartSnapshot();
    pushLog({
      msg: t("log.seasonStartPro", { team: player.teamName, age: player.age }),
      kind: "info",
    });
    return { ended: false, enteredSangmu: true };
  }

  // 상무 피닉스 1시즌 완주 후 원소속 구단 복귀 (콜업 기준 충족 시 1군, 미달 시 원단계)
  if (player.stage === "sangmu") {
    player.militaryState = "discharged";
    const promoStage = checkPromotion(player);
    const returnStage = promoStage ?? (player.preMilitaryStage === "pro1" ? "pro1" : "pro2");
    player.clubId = player.preMilitaryClubId ?? player.favoriteClubId ?? player.clubId;
    const pool = getTeamPool(returnStage, getLocale());
    const keepClub = teamForStageKeeping(pool, player);
    player.stage = returnStage;
    player.teamName = keepClub.name;
    player.clubId = keepClub.parentClubId ?? keepClub.clubId ?? player.clubId;
    player.gamesSinceLastPitch = 99;
    player.injury = null;
    resetGameDateForNewSeason(state.gameDate);
    state.league = createLeague(returnStage, player.teamName, { player });
    state.season = createSeason(returnStage);
    captureSeasonStartSnapshot();
    pushLog({
      msg: t("log.stageTransition", { stage: t("stage." + returnStage), team: player.teamName }),
      kind: "good",
    });
    return { ended: false, promoted: returnStage === "pro1", discharged: true, fromStage: "sangmu", toStage: returnStage };
  }

  // 콜업 체크 (KBO 2군/상무 → 1군 / MLB 마이너 각 단계 → 다음 단계)
  const promotion = checkPromotion(player);
  if (promotion) {
    const fromStage = player.stage;
    const pool = getTeamPool(promotion, getLocale());
    player.stage = promotion;
    convertPlayerCurrencyOnStageChange(player, fromStage, promotion);
    const keepClub = teamForStageKeeping(pool, player);
    player.teamName = keepClub.name;
    player.clubId = keepClub.parentClubId ?? keepClub.clubId ?? player.clubId;
    player.isDevelopmental = false;
    player.gamesSinceLastPitch = 99;
    player.injury = null;
    resetGameDateForNewSeason(state.gameDate);
    state.league = createLeague(promotion, player.teamName, { player });
    state.season = createSeason(promotion);
    captureSeasonStartSnapshot();
    pushLog({
      msg: t("log.promoted", { stage: t("stage." + promotion), team: player.teamName }),
      kind: "good",
    });
    return { ended: false, promoted: true, fromStage, toStage: promotion };
  }

  // 강등 체크 (노쇠 등으로 유지 임계 미달) — 콜업이 아닐 때만. 한 단계 하향 후 모달로 은퇴 선택 제공.
  const demotion = checkDemotion(player);
  if (demotion) {
    const fromStage = player.stage;
    const pool = getTeamPool(demotion, getLocale());
    player.stage = demotion;
    convertPlayerCurrencyOnStageChange(player, fromStage, demotion);
    const keepClub = teamForStageKeeping(pool, player);
    player.teamName = keepClub.name;
    player.clubId = keepClub.parentClubId ?? keepClub.clubId ?? player.clubId;
    player.gamesSinceLastPitch = 99;
    player.injury = null;
    resetGameDateForNewSeason(state.gameDate);
    state.league = createLeague(demotion, player.teamName, { player });
    state.season = createSeason(demotion);
    captureSeasonStartSnapshot();
    pushLog({
      msg: t("log.demoted", { stage: t("stage." + demotion), team: player.teamName }),
      kind: "bad",
    });
    return { ended: false, demoted: true, fromStage, toStage: demotion };
  }

  // 강제 은퇴(방출) — 최하위 단계 평균 이하 또는 연령 한계. 콜업/강등이 아닐 때만 도달.
  if (checkForcedRetirement(player)) {
    state.career = { ended: true, reason: "forcedRetire" };
    pushLog({ msg: t("log.forcedRetire"), kind: "bad" });
    return { ended: true, forcedRetire: true };
  }

  // 다음 학년 시작 — 캘린더도 3월 1일로 리셋 (year +1)
  resetGameDateForNewSeason(state.gameDate);
  // NPC 풀 carry-over: 나이 +1, 성장/노화, 졸업/은퇴, 신인 합류
  if (state.league && state.league.stage === player.stage) {
    ageUpLeague(state.league);
  } else {
    state.league = createLeague(player.stage, player.teamName);
  }
  state.season = createSeason(player.stage);
  captureSeasonStartSnapshot();
  // 고교/대학은 "{grade}학년", 프로·MLB 는 학년 개념이 없으므로 "만N세 시즌" (17학년 오표기 방지).
  const startMsg = (player.stage === "high" || player.stage === "univ")
    ? t("log.seasonStart", { team: player.teamName, grade: player.grade })
    : t("log.seasonStartPro", { team: player.teamName, age: player.age });
  pushLog({ msg: startMsg, kind: "info" });
  return { ended: false };
}

// 진로 종합 점수 — 능력치 평균 + 최고 능력치 보정 + 명성.
// FA 오퍼 강도, 드래프트 라운드, 메뉴 표시용. 명성이 영향 줄 수 있음 (의도).
// 콜업/MLB 진입 단계/MLB 오퍼는 promotionScore (실력만) 사용.
export function compositeScore(player) {
  const b = player.batter;
  const p = player.pitcher;
  const stats = [
    b.contact, b.power, b.eye, b.speed, b.defense,
    p.velocity, p.control, p.breaking, p.stamina, p.mental,
  ];
  const avg = stats.reduce((a, c) => a + c, 0) / stats.length;
  const max = Math.max(...stats);
  return avg + Math.max(0, max - 100) * 0.5 + (player.fame ?? 0) * 0.2;
}

// 실력 점수 — 능력치 평균만. fame, max bonus 제외.
// 콜업 사다리, MLB 진입 시작 단계, MLB 오퍼, 드래프트 stage 결정에 사용.
// 명성 높지만 실력 낮은 캐릭터가 메이저 직행하던 문제 해소.
export function promotionScore(player) {
  const b = player.batter;
  const p = player.pitcher;
  const stats = [
    b.contact, b.power, b.eye, b.speed, b.defense,
    p.velocity, p.control, p.breaking, p.stamina, p.mental,
  ];
  return stats.reduce((a, c) => a + c, 0) / stats.length;
}

// MLB 오퍼 산출 — 실력 점수(promotionScore) 임계별로 어느 강도의 팀에서 오퍼가 오는지.
// 반환: 매번 다른 오퍼 팀 배열 (풀 확대 + 랜덤). 점수 미달 시 빈 배열.
//
// 임계 / 오퍼 출처:
//   180+  → 상위 8팀 중 랜덤 3팀 (메이저 직행급)
//   145+  → 상위 12팀 중 랜덤 3팀
//   120+  → 8~20위 중 랜덤 2팀
//   100+  → 15~30위 중 랜덤 1팀
//   < 100 → 빈 배열 (오퍼 없음)
// 팀 명성 — strength 에서 도출(주인공 fame 스케일에 맞춤, 계수 4는 튜닝값).
// 명성 높은(강한) 팀은 명성 낮은 선수를 드래프트/영입하지 않는다(아래 게이트).
export function teamFame(team) {
  return Math.round((team?.strength ?? 60) * 4);
}

export function getMLBOffers(player) {
  const score = nationalTeamRating(player);
  const isKbo = player?.stage === "pro1" || player?.stage === "pro2";
  // KBO 포스팅/FA 경로는 KBO 7시즌+ & rating 165+, 아마추어 직행은 다회차 초인급(210+)만 허용.
  if (isKbo) {
    if ((player.kboSeasons ?? 0) < 7 && (player.kboQualifiedSeasons ?? 0) < 7) return [];
    if (score < 165) return [];
  } else if (score < 210) {
    return [];
  }
  const pool = getTeamPool("mlb", getLocale());
  if (!pool || pool.length === 0) return [];
  const pfame = player.fame ?? 0;
  const eligible = pool.filter(t => teamFame(t) <= pfame);
  const basePool = eligible.length > 0 ? eligible : pool.slice(-6);
  const sorted = [...basePool].sort((a, b) => b.strength - a.strength);
  const n = sorted.length;
  if (score >= 245) return pickRandom(sorted.slice(0, Math.max(1, Math.ceil(n * 0.4))), 3);
  if (score >= 205) return pickRandom(sorted.slice(0, Math.max(1, Math.ceil(n * 0.6))), 3);
  if (score >= 180) return pickRandom(sorted.slice(Math.floor(n * 0.3)), 2);
  return pickRandom(sorted.slice(Math.floor(n * 0.5)), 1);
}

export const MLB_POSTING_SEASONS = 7;
export const MLB_FA_SEASONS = 8;
export function checkMLBChallenge(player) {
  if (!player || player.stage !== "pro1") return null;
  const seasons = (player.kboSeasons ?? 0) + 1;
  let type = null;
  if (seasons >= MLB_FA_SEASONS) type = "fa";
  else if (seasons >= MLB_POSTING_SEASONS) type = "posting";
  if (!type) return null;
  return {
    type,
    offers: getMLBOffers({ ...player, kboSeasons: seasons }),
    kboSeasons: seasons,
    postingFeeEstimateUsdMan: type === "posting" ? calcPostingFeeUsdMan(5000) : 0,
  };
}

export function determineMLBStartStage(score) {
  if (score >= 245) return "mlb";
  if (score >= 205) return "mlb_aaa";
  if (score >= 175) return "mlb_aa";
  return "mlb_a";
}

// KBO 신인 드래프트 역순 배정 (최하위 구단 1순위) + 지역 연고 우선 지명 + 응원 구단 육성선수 입단 경로 제공
export function resolveKboDraftOffer({
  player,
  playerScore = null,
  favoriteClubId = null,
  leagueStandings = null,
  isRunBonus = 0,
  rng = Math.random,
} = {}) {
  const locale = getLocale();
  const score = playerScore ?? nationalTeamRating(player) + isRunBonus;
  const kboPool = getTeamPool("pro1", locale);
  const regionProIds = getRegionProTeamIds(player?.region);
  const regionPool = regionProIds.length > 0
    ? kboPool.filter((c) => regionProIds.includes(c.clubId))
    : [];
  const favId = favoriteClubId || (regionPool.length === 0 ? (player?.favoriteClubId || null) : null);
  const favClub = favId
    ? (kboPool.find((c) => c.clubId === favId) || getClubById(favId) || kboPool[0])
    : regionPool.length > 0
      ? regionPool[Math.floor(rng() * regionPool.length)]
      : kboPool[Math.floor(rng() * kboPool.length)];
  const favName = favClub ? (favClub.name || localizedField(favClub, "name", locale)) : "";

  let stage = null, round = null, signingBonus = 0;
  if (score >= 145)      { stage = "pro1"; round = 1; signingBonus = 50000; }
  else if (score >= 122) { stage = "pro1"; round = 2; signingBonus = 30000; }
  else if (score >= 102) { stage = "pro2"; round = 1; signingBonus = 18000; }
  else if (score >= 88)  { stage = "pro2"; round = 3 + Math.floor(rng() * 2); signingBonus = 10000; }
  else if (score >= 78)  { stage = "pro2"; round = 6 + Math.floor(rng() * 3); signingBonus = 5000; }

  const roundBoost = player ? effectAdd(player, "draftRound", "boost") : 0;
  if (stage && round !== null && roundBoost > 0) {
    round = Math.max(1, round - roundBoost);
    if (stage === "pro2" && round <= 2) {
      stage = "pro1";
      signingBonus = Math.max(signingBonus, 10000);
    }
  }

  // 전년도 순위 역순(최하위 약팀이 1순위) 정렬
  let orderedWeakFirst = [...kboPool].sort((a, b) => a.strength - b.strength);
  if (Array.isArray(leagueStandings) && leagueStandings.length > 0) {
    const revNames = [...leagueStandings].reverse().map((s) => s.clubId || s.name);
    orderedWeakFirst.sort((a, b) => {
      const ia = revNames.indexOf(a.clubId);
      const ib = revNames.indexOf(b.clubId);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }

  let pickedClub = null;
  if (stage) {
    const regionOrdered = regionProIds.length > 0
      ? orderedWeakFirst.filter((c) => regionProIds.includes(c.clubId))
      : [];
    if (regionOrdered.length > 0 && !favoriteClubId) {
      const matchingFav = player?.favoriteClubId
        ? regionOrdered.find((c) => c.clubId === player.favoriteClubId)
        : null;
      pickedClub = (matchingFav && round <= 2 && rng() < 0.5)
        ? matchingFav
        : regionOrdered[Math.floor(rng() * regionOrdered.length)];
    } else {
      const pickIdx = round === 1 ? 0 : Math.min(orderedWeakFirst.length - 1, round - 1);
      pickedClub = orderedWeakFirst[pickIdx];
      const favIdx = favId ? orderedWeakFirst.findIndex((c) => c.clubId === favId) : -1;
      const favIsBottomHalf = favIdx !== -1 && favIdx < Math.ceil(orderedWeakFirst.length / 2);
      if (favIdx !== -1 && round <= 2 && (favIsBottomHalf || roundBoost > 0 || rng() < 0.75)) {
        pickedClub = orderedWeakFirst[favIdx];
      }
    }
    if (player && round != null) {
      player.draftRound = round;
    }
  }

  const rawJersey = Number(player?.jerseyNumber ?? 7);
  const devClub = (!favoriteClubId && pickedClub) ? pickedClub : favClub;
  const devTeamName = devClub ? (devClub.name || localizedField(devClub, "name", locale)) : favName;
  const developmentalOffer = {
    status: "developmental",
    stage: "pro2",
    clubId: devClub?.clubId ?? kboPool[0]?.clubId ?? "kbo_busan",
    teamName: devTeamName,
    jerseyNumber: rawJersey >= 100 ? rawJersey : Math.max(100, rawJersey + 100),
    signingBonus: 0,
    salaryManWon: 3000,
    canPromoteAfterWeek: 8,
  };

  return {
    picked: stage != null,
    status: stage ? "drafted" : "undrafted",
    stage,
    round,
    overallPick: round ? (round - 1) * 10 + 1 : null,
    signingBonus,
    clubId: pickedClub?.clubId ?? null,
    teamName: pickedClub?.name ?? null,
    developmentalOffer,
  };
}

export function kboDraft(player) {
  return resolveKboDraftOffer({ player });
}

export function updateClubStrengthByContribution(clubId, playerSeasonWar, player = null) {
  if (clubId && player) recordVisitedClub(clubId);
  const club = getClubById(clubId);
  const base = club?.baseStrength ?? 70;
  if (!player) return base;
  if (!player.clubStrengthBoosts) player.clubStrengthBoosts = {};
  const curBoost = Number(player.clubStrengthBoosts[clubId] ?? 0);
  let delta = 0;
  if (playerSeasonWar >= 3.0) {
    delta = Math.min(3.8, 0.7 + (playerSeasonWar - 2.5) * 0.68);
  } else if (playerSeasonWar <= 0.2) {
    delta = -0.5;
  }
  const maxTotal = club?.league === "mlb" ? 93 : club?.league === "npb" ? 89 : 86;
  const maxBoost = Math.max(0, maxTotal - base);
  const nextBoost = Math.max(-4, Math.min(maxBoost, +(curBoost + delta).toFixed(2)));
  player.clubStrengthBoosts[clubId] = nextBoost;
  return +(base + nextBoost).toFixed(2);
}

function pickRandom(pool, n) {
  const arr = [...pool];
  const out = [];
  while (out.length < n && arr.length > 0) {
    const i = Math.floor(Math.random() * arr.length);
    out.push(arr.splice(i, 1)[0]);
  }
  return out;
}

// 진로 자격 판정 — 4 옵션: univ / kbo / mlb / retire
//   univ:   고교 졸업 시만 (대학 졸업자는 프로/은퇴)
//   kbo:    무조건 가능 (드래프트 결과는 별개 — 미지명 가능성 있음)
//   mlb:    MLB 오퍼가 있어야 가능
//   retire: 무조건 가능
export function eligibleCareerPaths(player) {
  const score = compositeScore(player);
  const mlbOffers = getMLBOffers(player);
  return {
    univ:   player.stage === "high",
    kbo:    true,
    mlb:    mlbOffers.length > 0,
    retire: true,
    score,
    mlbOffers,
  };
}

// 진로 선택 → stage 전환. 새 league + season 생성.
// targetStage: "univ" | "mlb" | "mlb_aaa" | "mlb_aa" | "mlb_a" | "pro1" | "pro2" | "sangmu" | "retire"
// teamNameOverride: MLB 오퍼 수락 또는 응원 구단 선택 시 직접 지정
export function transitionToStage(targetStage, teamNameOverride = null, opts = {}) {
  const { player } = state;
  if (targetStage === "retire") {
    state.career = { ended: true, reason: "retired" };
    pushLog({ msg: t("log.retired"), kind: "info" });
    return;
  }
  // 모든 시즌 전환 경로(해외/FA/트레이드/드래프트 직행 포함)에서 강제 은퇴(만 41세 한계 등) 적용.
  // transitionAfterSeason 을 거치지 않는 경로가 이 체크를 건너뛰던 버그 방지.
  if (targetStage !== "univ" && checkForcedRetirement(player)) {
    state.career = { ended: true, reason: "forcedRetire" };
    pushLog({ msg: t("log.forcedRetire"), kind: "bad" });
    return;
  }

  const pool = getTeamPool(targetStage, getLocale());
  let picked = null;
  if (opts.clubId) {
    picked = pool.find((tm) => tm.clubId === opts.clubId || tm.parentClubId === opts.clubId) ?? null;
  }
  if (!picked && teamNameOverride) {
    picked = pool.find((tm) => tm.name === teamNameOverride) ?? { name: teamNameOverride, clubId: findClubByTeamName(teamNameOverride)?.id ?? null };
  }
  if (!picked && pool.length > 0) {
    picked = pickTeamForStage(pool, player);
  }

  const prevStage = player.stage;
  player.stage = targetStage;
  player.grade = 1;
  convertPlayerCurrencyOnStageChange(player, prevStage, targetStage);
  if (targetStage === "univ") player.enteredViaUniv = true;
  player.teamName = picked?.name ?? teamNameOverride;
  player.clubId = picked?.parentClubId ?? picked?.clubId ?? opts.clubId ?? findClubByTeamName(player.teamName)?.id ?? player.clubId;
  if ((targetStage === "pro1" || targetStage === "pro2") && !player.kboOriginClubId && player.clubId) {
    player.kboOriginClubId = player.clubId;
  }
  if (opts.isDevelopmental !== undefined) player.isDevelopmental = Boolean(opts.isDevelopmental);
  if (opts.jerseyNumber !== undefined) player.jerseyNumber = opts.jerseyNumber;
  tryApplySameNumberSuccession(player);
  if (typeof opts.agreedSalary === "number" && opts.agreedSalary > 0) {
    player.salary = Math.round(opts.agreedSalary);
  }
  const signingBonus = Number(opts.signingBonus ?? 0);
  if (signingBonus > 0 && Number.isFinite(signingBonus)) {
    player.money = +(Number(player.money ?? 0) + signingBonus).toFixed(1);
    const bonusMsg = getLocale() === "ko"
      ? `프로 입단 계약금 ${signingBonus.toLocaleString()}만원 수령!`
      : `Received pro signing bonus: ${signingBonus.toLocaleString()} (10K KRW)!`;
    pushLog({ msg: bonusMsg, kind: "good" });
    pushToast(bonusMsg, "good");
  }
  player.gamesSinceLastPitch = 99;
  player.injury = null;
  // KBO 첫 진입은 고졸 8년·대졸 7년 FA 보류 기간, 이후 FA 재계약 및 NPB·MLB 진입은 지정 연수 또는 4년 계약.
  if (targetStage !== "univ" && targetStage !== "sangmu" && targetStage !== "retire") {
    const customYears = Number(opts.contractYears ?? 0);
    if (customYears > 0) {
      player.contract = { yearsLeft: customYears };
    } else if (targetStage === "pro1" || targetStage === "pro2") {
      const reqYears = player.enteredViaUniv ? 7 : 8;
      const remYears = Math.max(1, reqYears - (player.kboQualifiedSeasons ?? 0));
      player.contract = player.isFaSigned ? { yearsLeft: 4 } : { yearsLeft: remYears, isRookieReserve: true };
    } else {
      player.contract = { yearsLeft: 4 };
    }
  }

  resetGameDateForNewSeason(state.gameDate);
  state.league = createLeague(targetStage, player.teamName, { player });
  state.season = createSeason(targetStage);
  state.career = null;
  captureSeasonStartSnapshot();

  pushLog({
    msg: t("log.stageTransition", { stage: t("stage." + targetStage), team: player.teamName }),
    kind: "good",
  });
}

// 단계 이동 시 팀 결정 — 같은 구단 조직(clubId/parentClubId) 유지 우선
function teamForStageKeeping(pool, player) {
  const curId = player.clubId ?? findClubByTeamName(player.teamName)?.id;
  const sameById = curId ? pool.find((tm) => tm.parentClubId === curId || tm.clubId === curId) : null;
  const sameByName = pool.find((tm) => tm.name === player.teamName);
  return sameById ?? sameByName ?? pickTeamForStage(pool, player);
}

function pickTeamForStage(pool, player) {
  const score = compositeScore(player);
  const sorted = [...pool].sort((a, b) => b.strength - a.strength);
  if (sorted.length === 0) throw new Error("empty team pool");
  if (score >= 100) return sorted[0];
  if (score >= 85)  return sorted[Math.floor(Math.random() * Math.min(3, sorted.length))];
  if (score >= 70)  return sorted[Math.floor(Math.random() * Math.ceil(sorted.length / 2))];
  return sorted[Math.floor(Math.random() * sorted.length)];
}

// 휴식기 진입 시 계약 만료와 KBO 등록 요건을 함께 확인한다.
export function checkFreeAgency(player) {
  if (!player.contract) return null;
  if ((player.stage === "pro2" || player.stage === "npb2") && !player.isFaSigned) return null;
  // 휴식기 진입(이 체크) 후 advanceToNextSeason 에서 yearsLeft 가 1 줄어든다. 즉 방금 끝난 시즌이
  // 계약 마지막 해(yearsLeft===1)면 이번 휴식기에 FA. (예전 ===0 은 +1시즌 늦게 발동하던 버그.)
  if (player.contract.yearsLeft > 1) return null;
  if (player.stage === "high" || player.stage === "univ" || player.stage === "sangmu" || player.stage === "retire") return null;
  if (player.stage === "pro1" && (player.faCount ?? 0) === 0
      && !creditKboSeasonRegistration({ ...player }).isFaEligible) return null;
  const score = compositeScore(player);
  // FA 오퍼: compositeScore + fame 으로 결정. 점수 낮으면 잔류 권장 (오퍼 없음).
  const pool = getTeamPool(player.stage, getLocale());
  if (!pool || pool.length === 0) return { offers: [], canStay: true };
  // 팀 명성 > 주인공 명성이면 오퍼 제외(명문은 무명을 영입하지 않음).
  const pfame = player.fame ?? 0;
  const sorted = [...pool].filter(t => t.name !== player.teamName && teamFame(t) <= pfame)
                          .sort((a, b) => b.strength - a.strength);
  // 오퍼 수 제한 없음 — 점수가 높을수록 관심 구단이 늘고, 최상위는 전 구단이 오퍼.
  // 모달은 max-height+스크롤이라 오퍼가 많아도 표시 가능.
  let offers;
  const n = sorted.length;
  if (score >= 120)      offers = sorted;                                          // 전체 구단
  else if (score >= 100) offers = sorted.slice(0, Math.max(4, Math.ceil(n / 2)));  // 상위 절반(최소 4)
  else if (score >= 80)  offers = pickRandom(sorted, Math.min(3, n));              // 3팀
  else offers = [];

  const leagueSalaries = [];
  for (const tm of state.league?.teams ?? []) {
    const str = Number(tm.strength ?? 70);
    const roster = Array.isArray(tm.roster) && tm.roster.length > 0 ? tm.roster : null;
    if (roster) {
      const scored = roster.map((npc) => {
        const vals = npc.role === "pitcher"
          ? Object.values(npc.pitcher ?? {})
          : Object.values(npc.batter ?? {});
        const avgStat = vals.length > 0 ? vals.reduce((s, v) => s + Number(v || 0), 0) / vals.length : str * 2.2;
        return { npc, avgStat };
      }).sort((a, b) => b.avgStat - a.avgStat);

      scored.forEach(({ npc, avgStat }, clubIdx) => {
        const isMulti = Boolean(npc.isMultiYearContract ?? (clubIdx === 0 && avgStat >= 188));
        let estSal;
        if (clubIdx === 0) {
          estSal = 95000 + (str - 68) * 900 + Math.max(0, avgStat - 185) * 450;
        } else if (clubIdx <= 3) {
          // 구단 비다년 상위 1~3위(리그 상위 30명) = FA A등급 구간 (~50,000~86,000만원)
          estSal = 50000 + (3 - clubIdx) * 14500 + (str - 68) * 420 + Math.max(0, avgStat - 180) * 240;
        } else if (clubIdx <= 6) {
          // 구단 4~6위(리그 31~60위) = FA B등급 핵심 구간 (~21,000~42,000만원)
          estSal = 20500 + (6 - clubIdx) * 8500 + (str - 68) * 220 + Math.max(0, avgStat - 172) * 150;
        } else if (clubIdx <= 10) {
          // 구단 7~10위(리그 61~100위 경계) = 중하위 주전 (~11,500~18,500만원)
          estSal = 11500 + (10 - clubIdx) * 1650 + (str - 68) * 120;
        } else {
          estSal = 3000 + Math.max(0, 24 - clubIdx) * 580 + Math.max(0, avgStat - 165) * 60;
        }
        const npcSal = Number(npc.salary ?? Math.max(3000, Math.round(estSal)));
        leagueSalaries.push({ clubId: tm.clubId, salary: npcSal, isMultiYearContract: isMulti });
      });
    }
  }
  const faGrade = player.stage === "pro1" ? classifyFaGrade(player, leagueSalaries) : "C";
  const preFaExtension = player.stage === "pro1" ? offerPreFaMultiYearExtension(player, getClubById(player.clubId)) : null;
  return { offers, canStay: true, score, faGrade, preFaExtension };
}

function preserveSeasonClubBeforeTransfer(player) {
  if (state.player === player && state.season && state.league) {
    state.season.completedClubRecord ??= captureSeasonClubRecord(player, state.league);
  }
}

// FA 결정 적용 — stay: 같은 팀 4년 재계약 / leave: 새 팀 4년 계약.
// 새 팀은 같은 stage 의 다른 팀. 명성/계약금 보너스도 같이 부여.
export function applyFreeAgencyDecision(player, decision, newTeamName = null) {
  player.faCount = (player.faCount ?? 0) + 1;
  player.kboQualifiedSeasonsSinceLastFa = 0;
  player.isFaEligible = false;
  player.isFaSigned = true;
  if (decision === "stay") {
    player.contract = { yearsLeft: 4 };
    player._faJustResolved = true;
    addFame(player, 5);
    return { stayed: true, teamName: player.teamName, clubId: player.clubId };
  }
  const targetName = newTeamName ?? player.teamName;
  const pool = getTeamPool(player.stage, getLocale());
  const matched = pool.find((tm) => tm.name === targetName) ?? findClubByTeamName(targetName);
  preserveSeasonClubBeforeTransfer(player);
  player.teamName = targetName;
  player.clubId = matched?.parentClubId ?? matched?.clubId ?? matched?.id ?? player.clubId;
  tryApplySameNumberSuccession(player);
  player.contract = { yearsLeft: 4 };
  player._faJustResolved = true;
  addFame(player, 12);
  state.league = createLeague(player.stage, player.teamName, { player });
  return { stayed: false, teamName: player.teamName, clubId: player.clubId };
}

// 트레이드 동의권 임계 명성 — 이 값 미만이면 선수 동의 없이 구단이 일방 트레이드(자동 이적).
// 이 값 이상(어지간한 스타)이면 트레이드 모달로 수락/거절을 직접 선택.
export const TRADE_CONSENT_FAME = 50;

// 트레이드 굴림 — 휴식기 진입 시 낮은 확률로 다른 팀이 제안.
// 조건: 프로/MLB + 계약 잔여 1년 이상 (계약 중 트레이드만, 만료는 FA 분기).
// 8% 확률로 한 팀이 제안. 명성이 임계 이상이면 거절 가능(선수 동의권).
// 수락 시 계약 yearsLeft 그대로 인수 + 팀 변경.
export function maybeTradeOffer(player) {
  if (!player.contract || player.contract.yearsLeft <= 0) return null;
  if (player.stage === "high" || player.stage === "univ" || player.stage === "retire") return null;
  if (Math.random() > 0.08) return null;

  const pool = getTeamPool(player.stage, getLocale());
  if (!pool || pool.length < 2) return null;
  const candidates = pool.filter(t => t.name !== player.teamName);
  if (candidates.length === 0) return null;
  const fromTeam = candidates[Math.floor(Math.random() * candidates.length)];
  return {
    fromTeam: fromTeam.name,
    yearsLeft: player.contract.yearsLeft,
  };
}

// 트레이드 수락 — 새 팀 이적, 계약 잔여 인수, 명성 +5, league 재구성.
export function applyTradeAccept(player, newTeamName) {
  const pool = getTeamPool(player.stage, getLocale());
  const matched = pool.find((tm) => tm.name === newTeamName) ?? findClubByTeamName(newTeamName);
  preserveSeasonClubBeforeTransfer(player);
  player.teamName = newTeamName;
  player.clubId = matched?.parentClubId ?? matched?.clubId ?? matched?.id ?? player.clubId;
  tryApplySameNumberSuccession(player);
  // contract.yearsLeft 그대로 유지 — 계약 인수
  state.league = createLeague(player.stage, player.teamName, { player });
  addFame(player, 5);
}

// 콜업 사다리 — 시즌 종료 시 역할기반 rating(nationalTeamRating)이 임계 넘으면 다음 단계 승격.
// flat 평균 대신 "강한 포지션 + 양방향 프리미엄" — 특화 선수(한쪽만 탁월)도 강점으로 승격.
// rating 궤적: pro2 ~102-112 / pro1 115→174 / 마이너는 단계별로 더 높은 벽.
const PROMOTION_LADDER = {
  pro2:    { next: "pro1",    minScore: 128 },
  sangmu:  { next: "pro1",    minScore: 132 },
  npb2:    { next: "npb",     minScore: 158 },
  mlb_a:   { next: "mlb_aa",  minScore: 155 },
  mlb_aa:  { next: "mlb_aaa", minScore: 185 },
  mlb_aaa: { next: "mlb",     minScore: 225 },
};

const DEMOTION_LADDER = {
  pro1:    { down: "pro2",    minKeep: 102 },
  npb:     { down: "npb2",    minKeep: 138 },
  mlb:     { down: "mlb_aaa", minKeep: 195 },
  mlb_aaa: { down: "mlb_aa",  minKeep: 160 },
  mlb_aa:  { down: "mlb_a",   minKeep: 135 },
};

export function checkDemotion(player) {
  const rule = DEMOTION_LADDER[player.stage];
  if (!rule) return null;
  return nationalTeamRating(player) < rule.minKeep ? rule.down : null;
}

// 강제 은퇴(방출) — 최하위 단계(pro2/mlb_a)에서 노쇠로 기량이 떨어진 베테랑이 더 받아줄 팀이 없어 은퇴.
//   ★ 어린 유망주(2군에서 성장 중)는 제외 — 만 34세 이상 + 해당 단계 floor 미만일 때만.
//     (예전엔 age 게이트가 없어 만 21세 신예도 평균 이하라며 방출되던 버그.)
//   + 연령 한계: 만 41세 이상은 기량과 무관히 현역 마감(NPC 도 40 전후 은퇴).
const FORCED_RETIRE_FLOOR = { pro2: 90, npb2: 96, mlb_a: 100 };
const FORCED_RETIRE_MIN_AGE = 34;
export function checkForcedRetirement(player) {
  if (!player) return false;
  if (player.stage === "high" || player.stage === "univ" || player.stage === "retire") return false;
  const age = player.age ?? 0;
  if (age >= 41) return true;
  const floor = FORCED_RETIRE_FLOOR[player.stage];
  return floor != null && age >= FORCED_RETIRE_MIN_AGE && nationalTeamRating(player) < floor;
}

export function checkPromotion(player) {
  const rule = PROMOTION_LADDER[player.stage];
  if (!rule) return null;
  return nationalTeamRating(player) >= rule.minScore ? rule.next : null;
}

// 현재 단계에서 다음 무대(승격/드래프트/해외진출/HOF)까지의 스카우트 목표 게이지 데이터.
export function getNextStageGoal(player, locale = "ko") {
  if (!player) return null;
  const isKo = locale === "ko";
  const rating = Math.round(nationalTeamRating(player));
  const stage = player.stage;

  if (stage === "high" || stage === "univ") {
    const target = rating < 95 ? 95 : 118;
    const label = rating < 95
      ? (isKo ? "프로 지명권" : "Pro Draft")
      : (isKo ? "1라운드 지명" : "1st Round");
    return {
      label,
      current: rating,
      target,
      pct: Math.min(100, Math.round((rating / target) * 100)),
      sub: `${rating}/${target}`,
    };
  }

  const ladder = PROMOTION_LADDER[stage];
  if (ladder) {
    const nextMapKo = {
      pro1: "KBO 1군 콜업",
      npb: "NPB 1군 승격",
      mlb_aa: "MLB AA 승격",
      mlb_aaa: "MLB AAA 승격",
      mlb: "메이저리그 콜업",
    };
    const nextMapEn = {
      pro1: "KBO 1st Team Call-up",
      npb: "NPB 1st Team",
      mlb_aa: "MLB AA Promotion",
      mlb_aaa: "MLB AAA Promotion",
      mlb: "MLB Majors Call-up",
    };
    const target = ladder.minScore;
    return {
      label: isKo ? (nextMapKo[ladder.next] || ladder.next) : (nextMapEn[ladder.next] || ladder.next),
      current: rating,
      target,
      pct: Math.min(100, Math.round((rating / target) * 100)),
      sub: isKo ? `승격 지수 ${rating}/${target}` : `Rating ${rating}/${target}`,
    };
  }

  if (stage === "pro1") {
    const kboS = Number(player.kboSeasons ?? 0);
    const needS = Math.max(0, MLB_POSTING_SEASONS - kboS);
    const target = 165;
    return {
      label: isKo ? "MLB 포스팅 도전" : "MLB Posting Target",
      current: rating,
      target,
      pct: Math.min(100, Math.round((rating / target) * 100)),
      sub: needS > 0
        ? (isKo ? `지수 ${rating}/${target} · ${needS}시즌 남음` : `${rating}/${target} · ${needS}y left`)
        : (isKo ? `지수 ${rating}/${target} · 자격 충족` : `${rating}/${target} · Eligible`),
    };
  }

  if (stage === "npb") {
    const target = 205;
    return {
      label: isKo ? "MLB FA 진출" : "MLB FA Target",
      current: rating,
      target,
      pct: Math.min(100, Math.round((rating / target) * 100)),
      sub: isKo ? `지수 ${rating}/${target}` : `Rating ${rating}/${target}`,
    };
  }

  if (stage === "mlb") {
    const target = 245;
    return {
      label: isKo ? "명예의 전당 레전드" : "Hall of Fame Legend",
      current: rating,
      target,
      pct: Math.min(100, Math.round((rating / target) * 100)),
      sub: isKo ? `지수 ${rating}/${target}` : `Rating ${rating}/${target}`,
    };
  }

  return null;
}

// ── 시즌 개막 스냅샷 & 광고 보상 시즌 재도전 (커리어당 1회) ───────────────
export function captureSeasonStartSnapshot() {
  if (!state.player) return null;
  const pClone = JSON.parse(JSON.stringify(state.player));
  if (Array.isArray(pClone.tournamentHistory) && pClone.tournamentHistory.length > 30) {
    pClone.tournamentHistory = pClone.tournamentHistory.slice(-30);
  }
  const dClone = state.gameDate ? JSON.parse(JSON.stringify(state.gameDate)) : null;
  const seasonKey = `${state.player.careerId}:${state.player.age}:${state.player.stage}:${state.player.grade}`;
  state.seasonStartSnapshot = {
    seasonKey,
    stage: state.player.stage,
    gameDate: dClone,
    player: pClone,
  };
  return state.seasonStartSnapshot;
}

export function canReplaySeasonWithAd() {
  return Boolean(
    state.player
    && !state.player.adSeasonRetryUsed
    && !state.player.regressionScored
    && state.seasonStartSnapshot
    && state.seasonStartSnapshot.player?.careerId === state.player.careerId
  );
}

export function replaySeasonFromSnapshot() {
  if (!canReplaySeasonWithAd()) return { ok: false, reason: "not_available" };
  const snap = state.seasonStartSnapshot;
  const restoredPlayer = JSON.parse(JSON.stringify(snap.player));
  restoredPlayer.adSeasonRetryUsed = true;
  state.player = restoredPlayer;
  if (snap.gameDate) {
    state.gameDate = JSON.parse(JSON.stringify(snap.gameDate));
  } else if (state.gameDate) {
    state.gameDate = {
      year: state.gameDate.year,
      day: 1,
      month: 3,
      dayOfMonth: 1,
      dayOfWeek: 0,
    };
  }
  state.career = null;
  state.offseason = null;
  state.pendingFinal = null;
  state.pendingPostseason = null;
  state.pendingEvents = [];
  state.pendingClutch = null;
  state.pendingDilemma = null;
  state.pendingMentor = null;
  state.pendingGearRebuy = [];
  state.paused = true;

  state.league = createLeague(restoredPlayer.stage, restoredPlayer.teamName, { player: restoredPlayer });
  const restoredTeam = getPlayerTeam(state.league);
  if (restoredTeam) {
    restoredPlayer.teamName = restoredTeam.name;
    restoredPlayer.clubId = restoredTeam.clubId;
  }
  state.season = createSeason(restoredPlayer.stage);
  captureSeasonStartSnapshot();
  pushLog({
    msg: getLocale() === "ko" ? "📺 시즌을 개막 상태로 되돌려 다시 도전합니다!" : "📺 Replaying the season from Opening Day!",
    kind: "good",
  });
  return { ok: true };
}
