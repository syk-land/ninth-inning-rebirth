// 주 단위 턴 진행
// 한 주: 5칸 평일 (각각 train/work/rest 선택) + 주말 자동 경기 시뮬레이션
// 시즌 종료 시 다음 학년/단계 분기

import { state, pushLog, pushToast } from "../state.js";
import {
  applyTraining, applyWork, applyRest, tickConditionWeekly, ageUp, overallScore, applyGameExperience, applyInjury,
  BATTER_STATS, PITCHER_STATS, getPlayerStatCap,
} from "./player.js";
import { completeClutchGame, simulateGame } from "./simulator.js";
import { getPlayerTeam, getTeamById, standings } from "./league.js";
import { t, getLocale } from "../i18n/index.js";
import { checkFinalAdvance } from "./finals.js";
import { evaluateAndApplySeasonAwards } from "./awards.js";
import { checkScheduledEvents, checkOffseasonEvents } from "./seasonEvents.js";
import { detectMilestones } from "./milestones.js";
import { checkPostseasonAdvance } from "./postseason.js";
import { directionTargets, clampStatsToDirection, rollWeeklyCoachHints, getActiveCoachHintForPreset } from "./autoTrain.js";
import { maybeShowSeasonAd } from "./ads.js";
import { updateClubStrengthByContribution, captureSeasonStartSnapshot } from "./career.js";
import { ensureRunRivals, recordNemesisEncounter, resolveNemesisAvenged, isCrossRunNemesisEntry, countPendingNemeses } from "./rivals.js";
import { normalizeClutchOutcome, pickClutchScenario, isPastLifeClutchScenario, rollClutchFallback } from "./clutchAtBat.js";
import { generateMediaReaction, pickDilemmaEvent } from "./seasonEvents.js";
import { evaluateSeasonTraitProgression } from "./traitEffects.js";
import { updateFaRegistrationDays } from "./faAndPosting.js";
import { loadRegressionMeta, saveRegressionMeta, addBalance } from "./regression.js";
import { getEquippedShopBonuses, applyGearDurabilityWear, expireCareerShopItems } from "./economy.js";
import { pickLegacyMentorEvent } from "./hallOfFame.js";
import { evaluateMetaAchievements } from "./achievements.js";

export function createSeason(stage) {
  return {
    stage,
    weekIndex: 0,
    dayIndex: 0,        // 0..4 (월~금)
    weekActions: [],    // [{day, action, detail}]
    weekResults: [],    // 주말 경기 결과 (슬림 — UI 표시용 필드만)
    // seasonResults 제거됨 — read 하는 곳이 없는 데드 코드였고 매주 push 로 NPC roster 가 누적되어 3+ MB 폭증 원인.
    weeklyHints: rollWeeklyCoachHints(state.player, state.regression),
    finished: false,
  };
}

// 한 게임 result 에서 UI 가 실제 쓰는 필드만 추려 저장 — team.roster / 옛 lineup 등 큰 객체 제외.
// renderLastWeekBody 가 사용하는 필드: team.name/isPlayerTeam, score, mainPlayer.{roles,batterBox,pitcherBox,events,lineupSlot}.
function slimGameResult(r) {
  return {
    ...(r.pending ? {
      pending: true,
      clutch: r.clutch,
      lastPitchTelemetry: r.lastPitchTelemetry,
      rivalEncounters: r.rivalEncounters,
    } : {}),
    ...(r.winner ? { winner: r.winner } : {}),
    home: { innings: r.home?.innings, team: { clubId: r.home?.team?.clubId ?? null, name: r.home?.team?.name, isPlayerTeam: !!r.home?.team?.isPlayerTeam }, score: r.home?.score ?? 0 },
    away: { innings: r.away?.innings, team: { clubId: r.away?.team?.clubId ?? null, name: r.away?.team?.name, isPlayerTeam: !!r.away?.team?.isPlayerTeam }, score: r.away?.score ?? 0 },
    mainPlayer: r.mainPlayer ? {
      roles: r.mainPlayer.roles,
      batStatus: r.mainPlayer.batStatus,
      batterBox: r.mainPlayer.batterBox,
      pitcherBox: r.mainPlayer.pitcherBox,
      events: r.mainPlayer.events,
      lineupSlot: r.mainPlayer.lineupSlot,
      hbpInjury: r.mainPlayer.hbpInjury,
    } : null,
  };
}

// 평일 한 칸(하루) 행동 적용. reason은 i18n 키 (reason.<key>).

function handleDepletedGear(depleted) {
  if (!Array.isArray(depleted) || depleted.length === 0) return;
  const isKo = state.locale === "ko";
  if (!Array.isArray(state.pendingGearRebuy)) state.pendingGearRebuy = [];
  for (const d of depleted) {
    const nm = isKo ? d.nameKo : d.nameEn;
    if (d.autoRebought) {
      const msg = isKo
        ? `${nm} 내구도 소진 → 자동 재구매 완료`
        : `${nm} worn out -> auto-repurchased`;
      // 반복 알림은 화면 가리는 토스트 대신 하단 상태바 로그로 통합
      pushLog({ msg, kind: "info" });
    } else {
      if (!state.pendingGearRebuy.some((x) => x.itemId === d.itemId)) {
        state.pendingGearRebuy.push(d);
      }
      // 평일 훈련 도중 강제 일시정지를 피하고 주말 종료 시점에 재구매 모달을 일괄 노출
      const waitMsg = isKo
        ? `${nm} 내구도 소진 (주말 종료 시 재구매 안내)`
        : `${nm} worn out (repurchase prompt after weekend)`;
      pushLog({ msg: waitMsg, kind: "warn" });
    }
  }
}

export function doDailyAction(action, detail, opts = {}) {
  const { player, season } = state;
  if (!season || season.finished) return { ok: false, reason: "noSeason" };
  if (state.pendingClutch?.game) return { ok: false, reason: "clutchPending" };
  if (season.dayIndex >= 5) return { ok: false, reason: "weekendPending" };

  // 첫 주 첫 날 스냅샷 보정 (new game 직후 gameDate 가 세팅되는 경로 포함)
  if (season.weekIndex === 0 && season.dayIndex === 0 && state.gameDate && player) {
    const curKey = `${player.careerId}:${player.age}:${player.stage}:${player.grade}`;
    if (state.seasonStartSnapshot?.seasonKey !== curKey || !state.seasonStartSnapshot?.gameDate) {
      captureSeasonStartSnapshot();
    }
  }

  let res;
  if (action === "train") {
    const activeHint = getActiveCoachHintForPreset(season, state.autoMode);
    // opts.stat: 자동훈련이 방향 기준으로 고른 "올릴 능력치 하나" (있으면 그 능력치만 상승).
    res = applyTraining(player, detail, opts.stat ?? null, activeHint);
    if (res?.ok) {
      if (activeHint && !activeHint.claimedThisWeek) {
        activeHint.claimedThisWeek = true;
        const bStat = activeHint.bonusStat || opts.stat || "contact";
        const grp = BATTER_STATS.includes(bStat) ? "batter" : PITCHER_STATS.includes(bStat) ? "pitcher" : null;
        if (grp && typeof player[grp]?.[bStat] === "number") {
          const cap = getPlayerStatCap(player, bStat);
          player[grp][bStat] = +Math.min(cap, player[grp][bStat] + 0.8).toFixed(1);
          res.gained[bStat] = +((res.gained[bStat] ?? 0) + 0.8).toFixed(2);
        }
        let traitInspired = false;
        if (activeHint.sourceType === "legend" && activeHint.signatureTraitId) {
          if (!Array.isArray(player.catalogTraits)) player.catalogTraits = [];
          if (!player.catalogTraits.includes(activeHint.signatureTraitId) && Math.random() < 0.15) {
            player.catalogTraits.push(activeHint.signatureTraitId);
            traitInspired = true;
          }
        }
        res.coachCombo = true;
        res.coachName = getLocale() === "ko" ? activeHint.nameKo : activeHint.nameEn;
        season._lastCoachComboTs = Date.now();
        const statGain = `⚡ ${t("stat." + bStat)} +0.8`;
        const comboMsg = getLocale() === "ko"
          ? `${statGain} · ${res.coachName} 합류 특훈${traitInspired ? " · 비기 전수" : ""}`
          : `${statGain} · Combo with ${res.coachName}${traitInspired ? " · Trait Inspired" : ""}`;
        // 경기장 말풍선(! COMBO!!)과 이중 알림 방지를 위해 하단 로그로만 기록
        pushLog({ msg: comboMsg, kind: "good" });
      }
      // 상점 장비 제거(업적 장비 내구도 무제한 전환)로 훈련 내구도 소모 비활성화
    }
  } else if (action === "work") {
    res = applyWork(player);
  } else if (action === "rest") {
    res = applyRest(player);
  } else {
    return { ok: false, reason: "invalidAction" };
  }
  if (!res.ok) return res;

  season.weekActions.push({ day: season.dayIndex, action, detail, result: res });
  season.dayIndex++;
  return { ok: true, result: res };
}

// 한 주가 끝나면 주말 경기 진행
export function endWeek() {
  const { player, league, season } = state;
  if (state.pendingClutch?.game) return { ok: false, reason: "clutchPending" };
  if (season.dayIndex < 5) return { ok: false, reason: "midweek" };

  // 주말 컨디션/부상 갱신 + 체력 회복 (상점 스태프/숙면 및 NPB 6선발 로테이션 여유 보정 포함)
  tickConditionWeekly(player);
  const shopStam = getEquippedShopBonuses(player).weeklyStaminaRecovery ?? 0;
  const npbSixManRotationBonus = (player.stage === "npb" && (player.talent !== "batter" || player.archetype === "two_way")) ? 3 : 0;
  player.stamina = Math.min(player.maxStamina, player.stamina + 50 + shopStam + npbSixManRotationBonus);

  // NPC 부상 카운터 감소 — 게임 시뮬레이션 *전에* 처리해서, 이번 주에 새로
  // 발생한 부상은 다음 주 endWeek 부터 깎이도록.
  // NPC pitcher 휴식 카운터도 같이 ++ (이전 게임에 던졌으면 이번 주 휴식 1회).
  for (const team of league.teams) {
    for (const np of team.roster ?? []) {
      if (np.injury) {
        np.injury.weeksLeft = Math.max(0, np.injury.weeksLeft - 1);
        if (np.injury.weeksLeft <= 0) np.injury = null;
      }
      if (np.role === "pitcher") {
        np.gamesSinceLastPitch = (np.gamesSinceLastPitch ?? 99) + 1;
      }
    }
  }

  // 이번 주 일정
  const games = league.schedule[season.weekIndex] ?? [];
  const isLastWeek = season.weekIndex + 1 >= league.weeksPerSeason;
  const results = [];
  if (state.masterDb) ensureRunRivals(state);
  // 경기 경험치 클램프용 — 현재 훈련 방향의 능력치 목표 맵 (자동모드 없으면 null).
  const expTargets = directionTargets(player, state.autoMode);
  const teamId = getPlayerTeam(league)?.id;
  // Keep the unresolved game after any other player appearances this week.
  const lastPlayerGame = games.reduce((last, game, index) =>
    game.home === teamId || game.away === teamId ? index : last, -1);
  const canOfferClutch = state.masterDb && !isLastWeek && !state.pendingClutch
    && season.weekIndex >= 2 && season.weekIndex - (season.lastClutchWeek ?? -99) >= 3
    && (season.clutchCount ?? 0) < 3;
  for (const [gameIndex, g] of games.entries()) {
    const selectClutch = canOfferClutch && gameIndex === lastPlayerGame ? selectWeeklyClutch : null;
    const r = simulateGame(league, g, player, { selectClutch });
    results.push(r);
    if (r.pending) {
      notifyHighSchoolStatCaps(player, season, season.weekIndex);
      const { scenario, rivalId, ...clutch } = r.clutch;
      r.clutch = clutch;
      state.pendingClutch = {
        scenario, rivalId,
        game: { weekIndex: season.weekIndex, gameIndex, home: g.home, away: g.away },
        gameDate: state.gameDate ? { ...state.gameDate } : null,
      };
      season.clutchCount = (season.clutchCount ?? 0) + 1;
      season.lastClutchWeek = season.weekIndex;
    } else {
      applyWeeklyGameResult(r, expTargets, season.weekIndex, state.gameDate);
    }
    // 메인 강판 표시는 결승 라이브 모달의 PIT_CHANGE 이벤트로만 노출 — 일반 시즌은 토스트 없음.
    // 등판한 NPC pitcher 휴식 카운터 0 으로 reset.
    const usedPitchers = new Set(r.usedNpcPitcherIds);
    for (const team of [r.home.team, r.away.team]) {
      for (const npc of team.roster) {
        if (npc.role === "pitcher" && usedPitchers.has(npc.id)) npc.gamesSinceLastPitch = 0;
      }
    }
  }
  // 밸런스 방향이면 매주 능력치를 floor+band 이내로 재정렬 (보상/경험 어디서 솟든 같은 수치 유지).
  clampStatsToDirection(player, state.autoMode);

  // 슬림화된 결과만 저장 — team.roster / 큰 객체 제외. seasonResults 누적은 제거 (read 없음).
  season.weekResults = results.map(slimGameResult);
  season.weekIndex++;
  season.dayIndex = 0;
  season.weekActions = [];
  season.weeklyHints = rollWeeklyCoachHints(player, state.regression);

  if (!state.pendingClutch?.game) checkWeeklyEvents(player, league, season, state.gameDate);

  // 시즌 중 딜레마(60종) & 2회차+ 전생 멘토(20종) 이벤트 트리거
  if (state.masterDb && season.weekIndex < league.weeksPerSeason) {
    if (!season.dilemmaTriggered && !state.pendingDilemma && !state.pendingClutch && !state.pendingFinal
        && season.weekIndex >= 3 && Math.random() < 0.10) {
      const dil = pickDilemmaEvent(player, player.stage);
      if (dil) {
        state.pendingDilemma = { event: dil };
        season.dilemmaTriggered = true;
      }
    }
    if ((state.regression?.runs ?? 0) >= 1 && !season.mentorTriggered && !state.pendingMentor
        && !state.pendingDilemma && season.weekIndex >= 2 && Math.random() < 0.14) {
      const men = pickLegacyMentorEvent(player, state.regression);
      if (men) {
        state.pendingMentor = { event: men };
        season.mentorTriggered = true;
      }
    }
  }

  // 시즌 종료 체크
  if (isLastWeek) {
    season.finished = true;
    // 시즌 수상 판정 — player.awards 에 누적, season.awardsThisSeason 에 키 배열 저장
    const wonKeys = evaluateAndApplySeasonAwards(player, league, state.gameDate);
    season.awardsThisSeason = wonKeys;
    const isStudentStage = league.stage === "high" || league.stage === "univ";
    pushLog({
      msg: isStudentStage
        ? t("log.seasonEnd", { stage: t("stage." + league.stage), grade: player.grade })
        : t("log.seasonEndPro", { stage: t("stage." + league.stage), age: player.age }),
      kind: "info",
    });
    // 포스트시즌 진출 체크 — pro1/mlb 한정
    if (!state.pendingPostseason) {
      const ps = checkPostseasonAdvance(player, league);
      if (ps) state.pendingPostseason = ps;
    }
    // 비시즌 국제대회 체크 — 9월 AG / 11월 P12 가 시뮬 캘린더 한계로 시즌 중에 발화 못함.
    checkOffseasonEvents(player, state.gameDate?.year);
  }
  if (state.regression) {
    evaluateMetaAchievements(state.regression, player, season);
  }
  return { ok: true, results };
}

function selectWeeklyClutch(context) {
  if (context.outs < 2 && Math.random() >= 0.35) return null;
  const { player } = state;
  const mainClutchRole = context.role;
  const metaForClutch = state.regression ?? loadRegressionMeta();
  const completedRuns = Number(metaForClutch?.runs ?? 0);
  const rivalList = Array.isArray(state.masterDb?.rivals)
    ? state.masterDb.rivals
    : Array.isArray(state.masterDb?.characters?.rivals)
      ? state.masterDb.characters.rivals
      : [];
  const matchNemesisStageAndRole = (entry) => {
    if (!isCrossRunNemesisEntry(entry, metaForClutch)) return false;
    const dbRv = rivalList.find((rv) => rv && (rv.id === entry.rivalId || rv.rivalId === entry.rivalId)) ?? null;
    const entryStage = String(dbRv?.stage || entry?.stage || "");
    const curStage = String(player?.stage || "high");
    if (curStage === "high") {
      if (entryStage !== "high") return false;
    } else if (curStage === "univ") {
      if (entryStage !== "univ") return false;
    } else {
      if (entryStage === "high" || entryStage === "univ") return false;
      if (curStage.startsWith("mlb") && entryStage && !entryStage.startsWith("mlb")) return false;
      if (curStage.startsWith("npb") && entryStage && !entryStage.startsWith("npb")) return false;
      if (!curStage.startsWith("mlb") && !curStage.startsWith("npb") && (entryStage.startsWith("mlb") || entryStage.startsWith("npb"))) return false;
    }
    const rvRole = String(dbRv?.role || dbRv?.position || "").toLowerCase();
    const rvIsPitcher = rvRole === "pitcher" || rvRole === "sp" || rvRole === "rp" || rvRole === "cp" || rvRole === "p";
    const rvIsTwoWay = rvRole === "two_way" || rvRole === "twoway";
    if (mainClutchRole === "batter") {
      if (rvRole && !rvIsPitcher && !rvIsTwoWay) return false;
      if (!rvRole && entry.streakBrokenType && entry.streakBrokenType !== "hitless_stop") return false;
    } else {
      if (rvIsPitcher && !rvIsTwoWay) return false;
      if (!rvRole && entry.streakBrokenType && entry.streakBrokenType !== "scoreless_stop") return false;
    }
    return true;
  };
  const rivalId = context.rivalId;
  const crossRunOpp = rivalId && matchNemesisStageAndRole(metaForClutch?.nemesisLedger?.[rivalId]);
  const validPendingEntries = Object.values(metaForClutch?.nemesisLedger ?? {}).filter(matchNemesisStageAndRole);
  const allowPastLifeNemesis = completedRuns >= 1 && (Boolean(crossRunOpp) || validPendingEntries.length > 0);
  const picked = pickClutchScenario({
    stage: player.stage,
    role: mainClutchRole,
    clubId: player.clubId ?? null,
    proSeasons: Math.max(Number(player.kboQualifiedSeasons ?? 0), Array.isArray(player.careerHistory) ? player.careerHistory.filter((h) => h && !["high", "univ"].includes(h.stage)).length : 0),
    allowPastLifeNemesis,
  });
  if (!picked || picked.role !== mainClutchRole) return null;
  const opponentId = isPastLifeClutchScenario(picked) && !crossRunOpp
    ? validPendingEntries[0]?.rivalId ?? null
    : rivalId;
  if (isPastLifeClutchScenario(picked) && !opponentId) return null;
  const { inning, outs, runners, scoreDiff } = context;
  return { scenario: { ...picked, inning, outs, runners, scoreDiff }, rivalId: opponentId };
}

function applyWeeklyGameResult(r, expTargets, weekIndex, gameDate) {
  const { player, season } = state;
  if (r.mainPlayer && (r.mainPlayer.roles?.bat || r.mainPlayer.roles?.pitch)) {
    if (r.lastPitchTelemetry) state.lastPitchTelemetry = r.lastPitchTelemetry;
    if (r.mainPlayer.roles?.pitch) {
      player.gamesSinceLastPitch = 0;
    } else {
      player.gamesSinceLastPitch = (player.gamesSinceLastPitch ?? 99) + 1;
    }
    mergeSeasonStats(player, r.mainPlayer);
    applyGameExperience(player, r.mainPlayer, expTargets);
    player.seasonStats.games++;

    detectMilestones(player, r, gameDate);

    if (state.masterDb) {
      const metaWeek = state.regression ?? loadRegressionMeta();
      if (player?.clubId) {
        if (!Array.isArray(metaWeek.visitedClubs)) metaWeek.visitedClubs = [];
        if (!metaWeek.visitedClubs.includes(player.clubId)) {
          metaWeek.visitedClubs.push(player.clubId);
          saveRegressionMeta();
        }
      }

      if (r.rivalEncounters?.length) {
        const meta = metaWeek;
        if (!Array.isArray(meta.metRivalIds)) meta.metRivalIds = [];
        let metaDirty = false;
        for (const enc of r.rivalEncounters) {
          if (enc.rivalId && !meta.metRivalIds.includes(enc.rivalId)) {
            meta.metRivalIds.push(enc.rivalId);
            metaDirty = true;
          }
          const isGrudgeBreak = (enc.mainRole === "batter" && (enc.outcomeType === "K" || enc.outcomeType === "DP") && (r.mainPlayer.batterBox?.h ?? 0) === 0)
            || (enc.mainRole === "pitcher" && enc.outcomeType === "HR");
          const isRevengeWin = (enc.mainRole === "batter" && (enc.outcomeType === "HR" || enc.outcomeType === "2B"))
            || (enc.mainRole === "pitcher" && enc.outcomeType === "K");
          if (isRevengeWin && isCrossRunNemesisEntry(meta.nemesisLedger?.[enc.rivalId], meta)) {
            const av = resolveNemesisAvenged({ meta, rivalId: enc.rivalId, applyToMeta: false });
            if (av.bonusRebirthPts > 0) {
              addBalance(av.bonusRebirthPts);
              metaDirty = true;
            }
          } else if (isGrudgeBreak) {
            recordNemesisEncounter({
              meta,
              rivalId: enc.rivalId,
              rivalName: enc.rivalName,
              streakBrokenType: enc.mainRole === "batter" ? "hitless_stop" : "scoreless_stop",
              streakValue: 1,
              stage: player.stage,
              year: gameDate?.year ?? 2026,
            });
            metaDirty = true;
          }
        }
        if (metaDirty) saveRegressionMeta();
      }

      const ss = player.seasonStats ?? {};
      const hitHR = (r.mainPlayer.batterBox?.hr ?? 0) > 0;
      const multiHit = (r.mainPlayer.batterBox?.h ?? 0) >= 2;
      const pitBox = r.mainPlayer.pitcherBox;
      const greatPitch = Boolean(pitBox && (pitBox.w > 0 || (pitBox.ip >= 5 && (pitBox.er ?? 99) === 0)));

      // 2군(퓨처스) 주간 우수 성적 인센티브 (+300~500만원, 주당 최대 1회)
      if (player.stage === "pro2" && (hitHR || multiHit || greatPitch) && season._lastPro2BonusWeek !== weekIndex) {
        season._lastPro2BonusWeek = weekIndex;
        const bonus = (hitHR || greatPitch) ? 500 : 300;
        player.money = (player.money ?? 0) + bonus;
        const isKo = state.locale === "ko";
        pushLog({
          msg: isKo
            ? `[퓨처스 수당] 주간 맹활약 인센티브 +${bonus.toLocaleString()}만원`
            : `[Futures Bonus] Weekly standout incentive +${bonus.toLocaleString()}`,
          kind: "good",
        });
      }

      // 2군→1군 첫 승격 루키 마일스톤 (첫 안타 / 첫 승)
      if (player.stage === "pro1") {
        const hist = Array.isArray(player.careerHistory) ? player.careerHistory : [];
        const isFirstPro1AfterPro2 = hist.some((h) => h && h.stage === "pro2") && !hist.some((h) => h && h.stage === "pro1");
        if (isFirstPro1AfterPro2) {
          const isKo = state.locale === "ko";
          if (!player._pro1FirstHitLogged && (ss.h ?? 0) > 0) {
            player._pro1FirstHitLogged = true;
            pushLog({
              msg: isKo ? "[1군 첫 안타] 퓨처스 승격 후 감격의 1군 첫 안타 달성!" : "[1st Pro Hit] Recorded your first KBO 1st-team hit after call-up!",
              kind: "good",
            });
          }
          if (!player._pro1FirstWinLogged && (ss.w ?? 0) > 0) {
            player._pro1FirstWinLogged = true;
            pushLog({
              msg: isKo ? "[1군 첫 승] 퓨처스 승격 후 감격의 1군 첫 승 달성!" : "[1st Pro Win] Earned your first KBO 1st-team victory after call-up!",
              kind: "good",
            });
          }
        }
      }

      publishGamePerformance(player, r);
    }
  }
  notifyHighSchoolStatCaps(player, season, weekIndex);
  // HBP 부상 후처리 — simulator 가 메인의 hbpInjury 만 부착, NPC 는 직접 적용 완료.
  // v0.4 의 부위/후유증/토미존 로직은 applyInjury 내부에서 자동 처리됨.
  if (r.mainPlayer?.hbpInjury && !player.injury) {
    const sev = r.mainPlayer.hbpInjury.severity;
    applyInjury(player, sev);
    pushToast(t("toast.hbpInjury", { type: t("injury." + sev) }), "bad");
  }
}

const PERFORMANCE_MEDIA_CATEGORIES = {
  high: "hs_monster",
  univ: "university_performance",
  pro2: "draft_developmental",
  pro1: "win_streak_drought_end",
  sangmu: "military_sangmu_exempt",
};

function publishGamePerformance(player, result) {
  const { batStatus, batterBox, pitcherBox } = result.mainPlayer;
  const isKo = getLocale() === "ko";
  const lines = [];
  // A pinch hitter needs more than one plate appearance for a game feature.
  const pa = batterBox?.pa ?? 0;
  if ((batStatus === "starter" ? pa > 0 : batStatus !== "none" && pa >= 2)
      && (batterBox.hr > 0 || batterBox.h >= 2 || batterBox.rbi >= 3)) {
    const { h = 0, hr = 0, rbi = 0 } = batterBox;
    const batting = [isKo ? `${h}안타` : `${h} H`];
    if (hr > 0) batting.push(isKo ? `${hr}홈런` : `${hr} HR`);
    if (rbi >= 3) batting.push(isKo ? `${rbi}타점` : `${rbi} RBI`);
    lines.push(batting.join(isKo ? " " : ", "));
  }

  const outs = pitcherBox?.ipOuts ?? Math.round((pitcherBox?.ip ?? 0) * 3);
  if (pitcherBox && (pitcherBox.w > 0 || (outs >= 15 && pitcherBox.er <= 1))) {
    const wholeInnings = Math.floor(outs / 3);
    const partial = outs % 3;
    const innings = partial ? `${wholeInnings} ${partial}/3` : String(wholeInnings);
    const er = pitcherBox.er ?? 0;
    const pitching = isKo ? `${innings}이닝 ${er}자책점` : `${innings} IP, ${er} ER`;
    lines.push(pitcherBox.w > 0 ? `${pitching} (${isKo ? "승리" : "W"})` : pitching);
  }
  if (lines.length === 0) return;

  const stage = player.stage ?? "";
  const category = PERFORMANCE_MEDIA_CATEGORIES[stage]
    ?? (stage.startsWith("npb") ? "npb_performance" : stage.startsWith("mlb") ? "mlb_posting_callup" : "milestone");
  const team = result.home.team.isPlayerTeam ? result.home.team : result.away.team;
  generateMediaReaction(category, {
    playerName: player.name,
    clubName: team.name,
    clubId: player.clubId,
    statValue: lines.join(" · "),
  });
}

function notifyHighSchoolStatCaps(player, season, weekIndex) {
  if (player?.stage !== "high") return;
  if (!player._hsCapNotified || typeof player._hsCapNotified !== "object") player._hsCapNotified = {};
  const statCapsMeta = state?.regression?.permanentPurchases?.statCaps ?? {};
  const achBonus = (state?.regression?.unlockedItems ?? []).includes("ACH_RUN_10") ? 5 : 0;
  const statLabelsKo = {
    contact: "컨택", power: "파워", eye: "선구안", speed: "주력", defense: "수비",
    velocity: "구속", control: "제구", breaking: "변화구", stamina: "체력", mental: "멘탈",
  };
  const isKoLocale = /[가-힣]/.test(t("injury.minor"));
  for (const groupKey of ["batter", "pitcher"]) {
    const grp = player[groupKey];
    if (!grp || typeof grp !== "object") continue;
    for (const [statKey, rawVal] of Object.entries(grp)) {
      if (!(statKey in statLabelsKo) || player._hsCapNotified[statKey]) continue;
      const capVal = 150 + Math.max(0, Number(statCapsMeta[statKey] ?? 0)) * 5 + achBonus;
      if (Number(rawVal) >= capVal) {
        player._hsCapNotified[statKey] = true;
        const alertMsg = isKoLocale
          ? `${statLabelsKo[statKey]} 능력치가 고교 상한(${capVal})에 도달했습니다. 다른 훈련으로 전환해 효율을 높이세요!`
          : `${statKey.toUpperCase()} reached the High School cap (${capVal}). Switch training focus to avoid wasted gains!`;
        player.statCapReachedAlert = { stage: "high", stat: statKey, cap: capVal, week: weekIndex, message: alertMsg };
        if (season) season.statCapAlert = player.statCapReachedAlert;
        if (Array.isArray(state.logs)) state.logs.push({ msg: alertMsg, kind: "info" });
        pushToast(alertMsg, "info");
      }
    }
  }
}

function checkWeeklyEvents(player, league, season, gameDate) {
  if (!state.pendingFinal) {
    const adv = checkFinalAdvance(player, league, season, gameDate);
    if (adv) state.pendingFinal = adv;
  }
  checkScheduledEvents(player, gameDate);
}

export function resolvePendingClutch(outcomeType, { skipped = false, live = false, rng = Math.random } = {}) {
  const { pendingClutch: pending, season, league, player } = state;
  if (!pending?.scenario) return null;
  const { role, runners } = pending.scenario;
  const rolled = skipped ? rollClutchFallback(player, role, rng) : outcomeType;
  const type = normalizeClutchOutcome(rolled);
  const game = pending.game;
  if (!game) {
    // Older saves have a bonus scenario attached to an already settled game.
    if (live) {
      applyManualPlateAppearanceToSeasonStats(player, {
        role,
        outcomeType: type,
        basesOccupied: pending.scenario.basesOccupied ?? runners?.filter(Boolean).length ?? 1,
      });
    }
    state.pendingClutch = null;
    return { outcomeType: type };
  }

  const scheduled = league.schedule[game.weekIndex]?.[game.gameIndex];
  const boxscore = season.weekResults[game.gameIndex];
  if (season.weekIndex !== game.weekIndex + 1 || !boxscore?.pending
      || scheduled?.home !== game.home || scheduled?.away !== game.away) return null;
  const home = getTeamById(league, game.home);
  const away = getTeamById(league, game.away);
  if (!home || !away) return null;
  const result = {
    ...boxscore,
    home: { ...boxscore.home, team: home },
    away: { ...boxscore.away, team: away },
  };
  const resolution = completeClutchGame(result, type);
  season.weekResults[game.gameIndex] = slimGameResult(result);
  state.pendingClutch = null;
  const expTargets = directionTargets(player, state.autoMode);
  applyWeeklyGameResult(result, expTargets, game.weekIndex, pending.gameDate);
  clampStatsToDirection(player, state.autoMode);
  checkWeeklyEvents(player, league, season, pending.gameDate);
  if (state.regression) evaluateMetaAchievements(state.regression, player, season);

  const [myScore, theirScore] = home.isPlayerTeam
    ? [result.home.score, result.away.score]
    : [result.away.score, result.home.score];
  const score = `${myScore}-${theirScore}`;
  const { won, walkoff } = resolution;
  const play = t("event." + resolution.outcomeType);
  const isKo = getLocale() === "ko";
  const decisive = isKo
    ? walkoff ? `${won ? "끝내기 " : "끝내기 허용 · "}${play}` : play
    : walkoff ? `${won ? "Walk-off" : "Walk-off allowed"} · ${play}` : play;
  const summary = isKo
    ? `${decisive}${won ? "! 팀 승리" : `… ${theirScore - myScore}점 차 패배`} (${score})`
    : `${decisive} · Team ${won ? "wins" : "loses"} (${score})`;
  const kind = won ? "good" : "bad";
  pushLog({ msg: summary, kind });
  pushToast(summary, kind);
  state.mediaFeed ??= [];
  state.mediaFeed.unshift({
    id: `clutch_${pending.gameDate?.year ?? player.age}_${game.weekIndex}_${game.gameIndex}`,
    category: "clutch",
    headline: summary,
    subhead: `${player.name} · ${home.isPlayerTeam ? home.name : away.name}`,
    comments: [],
    year: pending.gameDate?.year,
    week: game.weekIndex + 1,
  });
  if (state.mediaFeed.length > 20) state.mediaFeed.length = 20;
  return { ...resolution, summary };
}

export function mergeSeasonStats(player, mainPlayer) {
  const ss = player.seasonStats;
  if (mainPlayer.batterBox) {
    const box = mainPlayer.batterBox;
    ss.pa += box.pa; ss.ab += box.ab; ss.h += box.h; ss.hr += box.hr;
    ss.bb += box.bb; ss.k += box.k; ss.tb += box.tb;
    ss.r   = (ss.r   ?? 0) + (box.r   ?? 0);
    ss.rbi = (ss.rbi ?? 0) + (box.rbi ?? 0);
    // 신규 부가 통계
    ss.hbp = (ss.hbp ?? 0) + (box.hbp ?? 0);
    ss.sf  = (ss.sf  ?? 0) + (box.sf  ?? 0);
    ss.sb  = (ss.sb  ?? 0) + (box.sb  ?? 0);
    ss.cs  = (ss.cs  ?? 0) + (box.cs  ?? 0);
    ss.dp  = (ss.dp  ?? 0) + (box.dp  ?? 0);
    ss.e   = (ss.e   ?? 0) + (box.e   ?? 0);
  }
  if (mainPlayer.pitcherBox) {
    const box = mainPlayer.pitcherBox;
    ss.pitchG++;
    // outs 단위 누적 → ip 는 ipOuts/3 합산. 강판되면 ipOuts < 27.
    ss.ipOuts = (ss.ipOuts ?? 0) + (box.ipOuts ?? 27);
    ss.ip = ss.ipOuts / 3;
    ss.er += box.er ?? 0;
    ss.pK += box.pK ?? 0;
    ss.pBB += box.pBB ?? 0;
    ss.pH += box.pH ?? 0;
    ss.pHR += box.pHR ?? 0;
    ss.pHbp = (ss.pHbp ?? 0) + (box.pHbp ?? 0);
    ss.w  = (ss.w  ?? 0) + (box.w  ?? 0);
    ss.l  = (ss.l  ?? 0) + (box.l  ?? 0);
    ss.sv = (ss.sv ?? 0) + (box.sv ?? 0);
  }
}

// 라이브 수동 경기(결승/포스트시즌/올스타/국제대회) 개인 성적을 시즌·통산 기록에 1회만 합산.
export function mergeLiveGameStatsOnce(player, result) {
  if (!player?.seasonStats || !result?.mainPlayer || result._seasonStatsMerged) return false;
  mergeSeasonStats(player, result.mainPlayer);
  result._seasonStatsMerged = true;
  return true;
}

// 9회말 클러치 직접 승부(단일 타석/투구) 결과를 시즌·통산 성적에 즉시 합산.
export function applyManualPlateAppearanceToSeasonStats(player, { role = "bat", outcomeType = "OUT", basesOccupied = 1 } = {}) {
  const ss = player?.seasonStats;
  if (!ss) return null;
  const occ = Math.max(0, Math.min(3, Number(basesOccupied) || 0));
  const out = String(outcomeType || "OUT").toUpperCase();
  if (role === "pit" || role === "pitcher") {
    const d = { ipOuts: 0, pK: 0, pBB: 0, pH: 0, pHR: 0, er: 0 };
    if (out === "K") {
      d.ipOuts = 1; d.pK = 1;
    } else if (out === "OUT" || out === "DP" || out === "SF") {
      d.ipOuts = out === "DP" ? 2 : 1;
      if (out === "SF" && occ > 0) d.er = 1;
    } else if (out === "BB" || out === "HBP") {
      d.pBB = 1;
      if (occ >= 3) d.er = 1;
    } else if (out === "HR") {
      d.pH = 1; d.pHR = 1; d.er = 1 + occ;
    } else if (out === "1B" || out === "2B" || out === "3B") {
      d.pH = 1;
      if (out === "3B") d.er = Math.max(1, occ);
      else if (out === "2B") d.er = occ >= 1 ? occ : 0;
      else if (occ >= 2) d.er = 1;
    }
    ss.ipOuts = (ss.ipOuts ?? 0) + d.ipOuts;
    ss.ip = ss.ipOuts / 3;
    ss.pK = (ss.pK ?? 0) + d.pK;
    ss.pBB = (ss.pBB ?? 0) + d.pBB;
    ss.pH = (ss.pH ?? 0) + d.pH;
    ss.pHR = (ss.pHR ?? 0) + d.pHR;
    ss.er = (ss.er ?? 0) + d.er;
    return { role: "pit", outcomeType: out, delta: d };
  }

  const d = { pa: 1, ab: 0, h: 0, hr: 0, bb: 0, k: 0, tb: 0, r: 0, rbi: 0 };
  if (out === "BB" || out === "HBP") {
    d.bb = 1;
    if (occ >= 3) d.rbi = 1;
  } else if (out === "SF") {
    d.rbi = occ > 0 ? 1 : 0;
  } else if (out === "1B") {
    d.ab = 1; d.h = 1; d.tb = 1;
    if (occ >= 2) d.rbi = 1;
  } else if (out === "2B") {
    d.ab = 1; d.h = 1; d.tb = 2;
    d.rbi = Math.max(1, occ);
  } else if (out === "3B") {
    d.ab = 1; d.h = 1; d.tb = 3;
    d.rbi = Math.max(1, occ);
  } else if (out === "HR") {
    d.ab = 1; d.h = 1; d.hr = 1; d.tb = 4; d.r = 1; d.rbi = 1 + occ;
  } else if (out === "K") {
    d.ab = 1; d.k = 1;
  } else {
    d.ab = 1;
  }
  ss.pa = (ss.pa ?? 0) + d.pa;
  ss.ab = (ss.ab ?? 0) + d.ab;
  ss.h = (ss.h ?? 0) + d.h;
  ss.hr = (ss.hr ?? 0) + d.hr;
  ss.bb = (ss.bb ?? 0) + d.bb;
  ss.k = (ss.k ?? 0) + d.k;
  ss.tb = (ss.tb ?? 0) + d.tb;
  ss.r = (ss.r ?? 0) + d.r;
  ss.rbi = (ss.rbi ?? 0) + d.rbi;
  return { role: "bat", outcomeType: out, delta: d };
}

export function captureSeasonClubRecord(player, league) {
  const team = getPlayerTeam(league);
  return {
    stage: league.stage,
    clubId: team?.clubId ?? player.clubId ?? null,
    teamName: team?.name ?? player.teamName,
    teamRecord: team?.record ? { ...team.record } : null,
    standings: standings(league).slice(0, 5).map(t => ({ name: t.name, w: t.record.w, l: t.record.l })),
  };
}

export function creditKboSeasonRegistration(player) {
  return updateFaRegistrationDays(player, Math.min(160, (player.seasonStats?.games ?? 0) * 6));
}

export function settleSeasonRecord(player, clubRecord, { creditRegistration = true } = {}) {
  // 누적 통계로 합산
  Object.keys(player.seasonStats).forEach(k => {
    player.careerStats[k] = (player.careerStats[k] ?? 0) + (player.seasonStats[k] ?? 0);
  });
  // 시즌 기록 보관 (간단)
  player.careerHistory.push({
    age: player.age,
    grade: player.grade,
    ...clubRecord,
    overall: overallScore(player),
    stats: { ...player.seasonStats },
  });
  // 약팀 동반 성장: 1군/MLB 활약에 비례해 소속 구단 strength 가산 + 시즌 특능 진화 + FA 등록일수 누적
  const ss = player.seasonStats ?? {};
  const ab = Math.max(1, ss.ab ?? 0);
  const ip = (ss.ipOuts ?? 0) / 3;
  const avg = (ss.h ?? 0) / ab;
  const era = ip > 0 ? ((ss.er ?? 0) * 9) / ip : 5.0;
  if ((clubRecord.stage === "pro1" || clubRecord.stage === "npb" || clubRecord.stage === "mlb") && clubRecord.clubId) {
    const ops = ((ss.h ?? 0) + (ss.bb ?? 0) + (ss.hbp ?? 0)) / Math.max(1, ss.pa ?? ab) + ((ss.tb ?? 0) / ab);
    const batWar = (ss.pa ?? 0) > 20 ? ((ops - 0.68) * 0.28 * (ss.pa ?? 0)) / 10 : 0;
    const pitWar = ip > 10 ? (((5.0 - era) / 9) * ip) / 10 : 0;
    updateClubStrengthByContribution(clubRecord.clubId, Math.max(0, batWar + pitWar), player);
  }
  evaluateSeasonTraitProgression(player, {
    pa: ss.pa ?? 0,
    avg,
    hr: ss.hr ?? 0,
    sb: ss.sb ?? 0,
    ip,
    era,
    k9: ip > 0 ? ((ss.pK ?? 0) * 9) / ip : 0,
    bb9: ip > 0 ? ((ss.pBB ?? 0) * 9) / ip : 0,
    wins: ss.w ?? 0,
    saves: ss.sv ?? 0,
    kRate: (ss.pa ?? 0) > 0 ? (ss.k ?? 0) / ss.pa : 0.2,
    walkRate: (ss.pa ?? 0) > 0 ? (ss.bb ?? 0) / ss.pa : 0.08,
  });
  if (creditRegistration && clubRecord.stage === "pro1") {
    const beforeQ = Number(player.kboQualifiedSeasons ?? 0);
    const faRes = creditKboSeasonRegistration(player);
    const faSeasonsAdded = Math.max(0, faRes.kboQualifiedSeasons - beforeQ);
    if (faSeasonsAdded > 0 && player.contract?.isRookieReserve && !player.isFaSigned) {
      player.contract.yearsLeft = Math.max(1, player.contract.yearsLeft - faSeasonsAdded);
    }
    if (player._faJustResolved) {
      player.kboQualifiedSeasonsSinceLastFa = 0;
      player.isFaEligible = false;
    }
  }
  // 리셋
  player.seasonStats = emptyStatsLike(player.seasonStats);
  expireCareerShopItems(player, { forceSeasonRoll: true });
}

// 시즌 → 다음 시즌으로 진급
export function advanceToNextSeason() {
  const { player, league, season } = state;
  clampStatsToDirection(player, state.autoMode);
  const servedMidSeasonMilitary = Boolean(player._skipEndOfSeasonCredit) && player.stage !== "sangmu";
  delete player._skipEndOfSeasonCredit;
  delete player.militaryAttemptedThisSeason;
  const clubRecord = season?.completedClubRecord ?? captureSeasonClubRecord(player, league);
  settleSeasonRecord(player, clubRecord, { creditRegistration: !servedMidSeasonMilitary });
  if (season) delete season.completedClubRecord;
  // 구버전 세이브에서 시즌 마지막 주에 남은 클러치도 제거.
  state.pendingClutch = null;
  // KBO 서비스 연수 — 포스팅(7시즌)/해외FA(8시즌) 자격용. KBO(1군/2군) 시즌만 누적.
  if (!servedMidSeasonMilitary && (player.stage === "pro1" || player.stage === "pro2")) {
    player.kboSeasons = (player.kboSeasons ?? 0) + 1;
  }
  if (!servedMidSeasonMilitary && (player.stage === "npb" || player.stage === "npb2")) {
    player.npbSeasons = (player.npbSeasons ?? 0) + 1;
  }
  if (!servedMidSeasonMilitary) {
    if (player.stage === "pro2") player.pro2Seasons = (player.pro2Seasons ?? 0) + 1;
    else player.pro2Seasons = 0;
  }
  delete player._overseasResolvedThisSeason;
  delete player._kboReturnResolvedThisSeason;
  if (!servedMidSeasonMilitary) {
    ageUp(player);
  }
  // 계약 연차 감소 (프로/MLB 단계만). 상무 복무 중 및 미등록 KBO 보류 연수는 동결.
  if (player._faJustResolved) {
    delete player._faJustResolved;
  } else if (player.stage !== "sangmu" && player.contract?.yearsLeft > 0
      && (!player.contract.isRookieReserve || player.isFaSigned)) {
    player.contract.yearsLeft -= 1;
  }
  maybeShowSeasonAd(player.careerHistory.length);
  return { stage: player.stage, grade: player.grade };
}

function emptyStatsLike(s) {
  const out = {};
  for (const k of Object.keys(s)) out[k] = 0;
  return out;
}
