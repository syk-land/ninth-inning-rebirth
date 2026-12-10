// D-30 실시간 해외 포스팅 · FA 입찰 카운트다운 + NPB 우회 조항 + KBO 복귀 FA 시스템

import { state, pushLog, pushToast } from "../state.js";
import { getLocale } from "../i18n/index.js";
import { getTeamPool, getClubById } from "../data/teams.js";
import { nationalTeamRating, addFame } from "./player.js";
import { getEquippedShopBonuses, isMlbCurrencyStage, KRW_MAN_PER_USD_MAN } from "./economy.js";
import { determineMLBStartStage, transitionToStage, captureSeasonStartSnapshot } from "./career.js";
import { advanceToNextSeason } from "./week.js";

export const JPY_MAN_TO_KRW_MAN = 0.9; // 1만 엔 ≈ 0.9만 원

function formatKrwEokKo(krwManWon) {
  const rounded = Math.max(0, Math.round(krwManWon));
  const eok = Math.floor(rounded / 10000);
  const rem = rounded % 10000;
  if (eok <= 0) return `${rounded.toLocaleString()}만원`;
  if (rem === 0) return `${eok.toLocaleString()}억 원`;
  return `${eok.toLocaleString()}억 ${rem.toLocaleString()}만원`;
}

function formatJpyEokManKo(jpyMan) {
  const rounded = Math.max(0, Math.round(jpyMan));
  const eok = Math.floor(rounded / 10000);
  const rem = rounded % 10000;
  if (eok <= 0) return `${rounded.toLocaleString()}만 엔`;
  if (rem === 0) return `${eok.toLocaleString()}억 엔`;
  return `${eok.toLocaleString()}억 ${rem.toLocaleString()}만 엔`;
}

export function formatDualOfferValue(amount, league, locale = getLocale()) {
  const val = Math.max(0, Math.round(Number(amount ?? 0)));
  if (league === "mlb") {
    const krwMan = Math.round(val * KRW_MAN_PER_USD_MAN);
    if (locale === "ko") {
      return `${val.toLocaleString()}만$ (약 ${formatKrwEokKo(krwMan)})`;
    }
    return `$${(val / 100).toFixed(2)}M (~₩${(krwMan / 10000).toFixed(1)}B)`;
  }
  const jpyMan = Math.round(val / JPY_MAN_TO_KRW_MAN);
  if (locale === "ko") {
    return `${formatJpyEokManKo(jpyMan)} (약 ${formatKrwEokKo(val)})`;
  }
  return `¥${(jpyMan / 100).toFixed(1)}M (~$${Math.round(val / KRW_MAN_PER_USD_MAN).toLocaleString()}0K)`;
}

export function checkOverseasWindowEligibility(player) {
  if (!player || player._overseasResolvedThisSeason) return null;
  const rating = nationalTeamRating(player);

  if (player.stage === "pro1") {
    const seasons = (player.kboSeasons ?? 0) + 1;
    if (seasons < 7 || rating < 145) return null;
    const windowType = seasons >= 8 ? "fa" : "posting";
    return {
      eligible: true,
      sourceLeague: "kbo",
      windowType,
      seasons,
      rating,
      targetLeagues: ["npb", "mlb"],
      clauseTriggered: false,
    };
  }

  if (player.stage === "npb") {
    const npbSeasonsAfter = (player.npbSeasons ?? 0) + 1;
    const clauseMet = Boolean(player.npbMlbClause?.active && npbSeasonsAfter >= (player.npbMlbClause.minSeasons ?? 2));
    const contractExpiring = (player.contract?.yearsLeft ?? 99) <= 1;
    const clubApproved = npbSeasonsAfter >= 3 && (player.clubTrust ?? 50) >= 65 && rating >= 180;
    if (!clauseMet && !contractExpiring && !clubApproved) return null;

    const windowType = clauseMet ? "npb_clause_posting" : contractExpiring ? "npb_fa" : "npb_posting";
    return {
      eligible: true,
      sourceLeague: "npb",
      windowType,
      seasons: npbSeasonsAfter,
      rating,
      targetLeagues: ["mlb"],
      clauseTriggered: clauseMet,
    };
  }

  return null;
}

export function checkKboReturnFaEligibility(player) {
  if (!player || player._kboReturnResolvedThisSeason) return null;
  const inOverseas = isMlbCurrencyStage(player.stage) || player.stage === "npb" || player.stage === "npb2";
  if (!inOverseas) return null;
  const expiring = (player.contract?.yearsLeft ?? 99) <= 1;
  const veteran = (player.age ?? 0) >= 31;
  if (!expiring && !veteran) return null;
  return {
    eligible: true,
    originClubId: player.kboOriginClubId || player.favoriteClubId || "kbo_busan",
    reason: expiring ? "contract_expiring" : "veteran_homecoming",
  };
}

function shufflePick(pool, count, rng) {
  const arr = [...pool];
  const out = [];
  while (out.length < count && arr.length > 0) {
    const idx = Math.floor(rng() * arr.length);
    out.push(arr.splice(idx, 1)[0]);
  }
  return out;
}

function buildOfferEntry({
  league,
  club,
  startStage,
  years,
  annualValue,
  arrivedDay,
  idx,
}) {
  const ann = Math.max(league === "mlb" ? 45 : 9000, Math.round(annualValue));
  return {
    id: `offer_${league}_${club.clubId || idx}_${arrivedDay}_${idx}`,
    league,
    clubId: club.clubId ?? null,
    teamName: club.name,
    region: club.region ?? "",
    strength: Number(club.strength ?? 76),
    startStage,
    years,
    annualValue: ann,
    totalValue: ann * years,
    currency: league === "mlb" ? "USD_MAN" : "KRW_MAN",
    arrivedDay,
    daysWaiting: 0,
    status: "active",
    bumpCount: 0,
    canAttachMlbClause: league === "npb" && years >= 3,
    mlbClauseSelected: false,
  };
}

function computeOfferFinancials(player, league, startStage, strength, scoutScore, agentMult, rng) {
  const randFactor = 0.92 + rng() * 0.2;
  if (league === "mlb") {
    const years = startStage === "mlb" ? (scoutScore >= 230 ? 5 : 4) : 2;
    const stageBase = startStage === "mlb"
      ? 650 + Math.max(0, scoutScore - 185) * 28
      : startStage === "mlb_aaa"
        ? 140 + Math.max(0, scoutScore - 155) * 4
        : 85;
    const marketBonus = strength >= 85 ? 1.2 : strength >= 80 ? 1.08 : 0.96;
    return {
      years,
      annualValue: Math.round(stageBase * marketBonus * agentMult * randFactor),
    };
  }
  const years = scoutScore >= 175 ? 4 : 3;
  const npbBase = 24000 + Math.max(0, scoutScore - 145) * 520;
  const marketBonus = strength >= 81 ? 1.18 : 1.0;
  return {
    years,
    annualValue: Math.round(npbBase * marketBonus * agentMult * randFactor),
  };
}

export function createOverseasWindowSession(player, eligibility, rng = Math.random) {
  const locale = getLocale();
  const bonuses = getEquippedShopBonuses(player);
  const rawRating = eligibility?.rating ?? nationalTeamRating(player);
  const scoutScore = Math.round(
    rawRating
    + (eligibility?.sourceLeague === "npb" ? 12 : 0)
    + (eligibility?.clauseTriggered ? 6 : 0)
    + (bonuses.postingScoutBonus ?? 0)
  );
  const agentMult = 1 + (bonuses.salaryNegotiationBonusPct ?? 0) / 100;

  const mlbPool = getTeamPool("mlb", locale);
  const npbPool = getTeamPool("npb", locale);
  const scheduledPool = [];
  let seq = 1;

  const allowNpb = !eligibility?.targetLeagues || eligibility.targetLeagues.includes("npb");
  if (allowNpb && npbPool.length > 0) {
    const npbSorted = [...npbPool].sort((a, b) => (b.strength ?? 75) - (a.strength ?? 75));
    const npbCount = scoutScore >= 195 ? 2 : scoutScore >= 168 ? 2 : 2 + (rng() < 0.5 ? 1 : 0);
    const sliceEnd = scoutScore >= 195 ? 5 : npbSorted.length;
    const chosenNpb = shufflePick(npbSorted.slice(0, sliceEnd), Math.min(npbCount, sliceEnd), rng);
    const arrivalDays = [26, 22, 16];
    chosenNpb.forEach((club, i) => {
      const fin = computeOfferFinancials(player, "npb", "npb", club.strength, scoutScore, agentMult, rng);
      scheduledPool.push(buildOfferEntry({
        league: "npb",
        club,
        startStage: "npb",
        years: fin.years,
        annualValue: fin.annualValue,
        arrivedDay: arrivalDays[i] ?? Math.max(6, 24 - i * 5),
        idx: seq++,
      }));
    });
  }

  const allowMlb = !eligibility?.targetLeagues || eligibility.targetLeagues.includes("mlb");
  if (allowMlb && mlbPool.length > 0) {
    const mlbSorted = [...mlbPool].sort((a, b) => (b.strength ?? 75) - (a.strength ?? 75));
    let mlbCount = 0;
    if (scoutScore >= 210) mlbCount = 3;
    else if (scoutScore >= 175) mlbCount = 2;
    else if (scoutScore >= 158) mlbCount = 1;
    else if (rng() < 0.28) mlbCount = 1;

    const mlbCandidates = scoutScore >= 220
      ? mlbSorted.slice(0, 12)
      : scoutScore >= 185
        ? mlbSorted.slice(4, 22)
        : mlbSorted.slice(12);
    const pickedMlb = shufflePick(mlbCandidates.length > 0 ? mlbCandidates : mlbSorted, mlbCount, rng);
    const arrivalDays = [24, 15, 7];
    const determinedStage = scoutScore >= 225 ? "mlb" : determineMLBStartStage(scoutScore);
    pickedMlb.forEach((club, i) => {
      const startStage = scoutScore >= 205 ? "mlb" : determinedStage === "mlb_a" ? "mlb_aa" : determinedStage;
      const fin = computeOfferFinancials(player, "mlb", startStage, club.strength, scoutScore, agentMult, rng);
      scheduledPool.push(buildOfferEntry({
        league: "mlb",
        club,
        startStage,
        years: fin.years,
        annualValue: fin.annualValue,
        arrivedDay: arrivalDays[i] ?? Math.max(5, 22 - i * 7),
        idx: seq++,
      }));
    });
  }

  const startLog = locale === "ko"
    ? `[D-30 개시] 스카우트 평가 ${scoutScore}점 — 해외 윈터미팅 공식 입찰 시장이 열렸습니다.`
    : `[D-30 Opened] Scout rating ${scoutScore} — overseas winter bidding has begun.`;

  return {
    dayLeft: 30,
    finished: false,
    pausedReason: null,
    pendingChoice: null,
    scoutScore,
    agentMult,
    eligibility,
    activeOffers: [],
    withdrawnOffers: [],
    scheduledPool,
    logs: [startLog],
    withdrawalRiskPerDay: 0.03,
    mediaPlayDone: false,
    showcaseDone: false,
    signedOffer: null,
    _nextSeq: seq,
  };
}

function appendSessionLog(session, text) {
  session.logs.unshift(text);
  if (session.logs.length > 40) session.logs.length = 40;
}

function createDarkHorseOffer(session, player, league, arrivedDay, rng) {
  const locale = getLocale();
  const pool = getTeamPool(league, locale);
  if (!pool || pool.length === 0) return null;
  const usedIds = new Set([
    ...session.activeOffers.map((o) => o.clubId),
    ...session.scheduledPool.map((o) => o.clubId),
  ]);
  const unused = pool.filter((c) => !usedIds.has(c.clubId));
  const src = unused.length > 0 ? unused : pool;
  const picked = src[Math.floor(rng() * src.length)];
  const startStage = league === "mlb"
    ? (session.scoutScore >= 190 ? "mlb" : "mlb_aaa")
    : "npb";
  const fin = computeOfferFinancials(player, league, startStage, picked.strength, session.scoutScore + 12, session.agentMult, rng);
  return buildOfferEntry({
    league,
    club: picked,
    startStage,
    years: fin.years,
    annualValue: Math.round(fin.annualValue * 1.1),
    arrivedDay,
    idx: session._nextSeq++,
  });
}

function bumpAllOffersPct(session, pct) {
  const mult = 1 + pct / 100;
  for (const offer of [...session.activeOffers, ...session.scheduledPool]) {
    offer.annualValue = Math.round(offer.annualValue * mult);
    offer.totalValue = offer.annualValue * offer.years;
  }
}

export function stepOverseasWindowDay(session, player, rng = Math.random, { autoResolveChoices = false } = {}) {
  if (!session || session.finished) {
    return { paused: true, reason: session?.pausedReason ?? "dday" };
  }
  const isKo = getLocale() === "ko";
  session.dayLeft = Math.max(0, session.dayLeft - 1);
  session.pausedReason = null;

  // 1. 주요 분기 선택 (D-20 언론 플레이, D-11 쇼케이스)
  if (session.dayLeft === 20 && !session.mediaPlayDone) {
    if (autoResolveChoices) {
      resolveOverseasChoice(session, player, "media_d20", "quiet_focus", rng);
    } else {
      session.pendingChoice = "media_d20";
      session.pausedReason = "choice";
      appendSessionLog(
        session,
        isKo
          ? "[D-20 분기] 현지 미디어와 에이전트발 언론 플레이 전략을 선택하세요."
          : "[D-20 Choice] Choose your winter media & negotiation stance."
      );
      return { paused: true, reason: "media_d20" };
    }
  }
  if (session.dayLeft === 11 && !session.showcaseDone) {
    if (autoResolveChoices) {
      resolveOverseasChoice(session, player, "showcase_d11", "medical_check", rng);
    } else {
      session.pendingChoice = "showcase_d11";
      session.pausedReason = "choice";
      appendSessionLog(
        session,
        isKo
          ? "[D-11 쇼케이스] 스카우트 합동 워크아웃·메디컬 쇼케이스 초청장이 도착했습니다."
          : "[D-11 Showcase] Scouts invited you to the winter workout showcase."
      );
      return { paused: true, reason: "showcase_d11" };
    }
  }

  // 2. 예정 오퍼 도착
  const arriving = session.scheduledPool.filter((o) => o.arrivedDay >= session.dayLeft);
  if (arriving.length > 0) {
    session.scheduledPool = session.scheduledPool.filter((o) => o.arrivedDay < session.dayLeft);
    for (const offer of arriving) {
      session.activeOffers.push(offer);
      const valText = formatDualOfferValue(offer.annualValue, offer.league, isKo ? "ko" : "en");
      appendSessionLog(
        session,
        isKo
          ? `📩 [D-${session.dayLeft} 오퍼 도착] ${offer.teamName} (${offer.years}년 · 연 ${valText})`
          : `📩 [D-${session.dayLeft} Offer] ${offer.teamName} (${offer.years}Y · ${valText}/yr)`
      );
    }
    session.pausedReason = "offer_arrived";
  }

  // 3. 대기 중인 오퍼 변동 (영입전 경쟁 상향 vs 구단 오퍼 철회)
  const remainingActive = [];
  let hadBiddingBump = false;
  let hadWithdrawal = false;
  for (const offer of session.activeOffers) {
    if (arriving.includes(offer)) {
      remainingActive.push(offer);
      continue;
    }
    offer.daysWaiting += 1;
    if (offer.daysWaiting >= 5 && rng() < session.withdrawalRiskPerDay) {
      offer.status = "withdrawn";
      session.withdrawnOffers.push(offer);
      hadWithdrawal = true;
      appendSessionLog(
        session,
        isKo
          ? `⚠️ [D-${session.dayLeft} 오퍼 철회] ${offer.teamName} 구단이 타 선수 영입 선회로 제안을 거두었습니다.`
          : `⚠️ [D-${session.dayLeft} Withdrawn] ${offer.teamName} pulled their offer after pivoting.`
      );
      continue;
    }
    remainingActive.push(offer);
  }
  session.activeOffers = remainingActive;

  if (session.activeOffers.length >= 2 && rng() < 0.12) {
    const bumpCandidates = session.activeOffers.filter((o) => o.bumpCount < 2);
    if (bumpCandidates.length > 0) {
      const target = bumpCandidates[Math.floor(rng() * bumpCandidates.length)];
      target.annualValue = Math.round(target.annualValue * 1.1);
      target.totalValue = target.annualValue * target.years;
      target.bumpCount += 1;
      hadBiddingBump = true;
      appendSessionLog(
        session,
        isKo
          ? `🔥 [D-${session.dayLeft} 영입전 가열] ${target.teamName} 구단이 연봉 제시액을 +10% 상향했습니다!`
          : `🔥 [D-${session.dayLeft} Bidding War] ${target.teamName} raised their offer by +10%!`
      );
    }
  }

  if (hadWithdrawal && !session.pausedReason) {
    session.pausedReason = "offer_withdrawn";
  } else if (hadBiddingBump && !session.pausedReason) {
    session.pausedReason = "bidding_bump";
  }

  // 4. 루머 피드
  if (!session.pausedReason && session.dayLeft > 0 && session.dayLeft % 3 === 0) {
    const rumorsKo = [
      `[윈터미팅] 복수 해외 구단 단장들이 ${player?.name ?? "선수"}의 타구속도·회전수 리포트를 열람 중입니다.`,
      "[스카우트 단신] 일본 퍼시픽 구단 아시아 스카우트 팀장이 영상 분석을 마쳤습니다.",
      "[현지 소식] 대형 FA 계약 연쇄 이동으로 내야·투수 슬롯 수요가 요동치고 있습니다.",
    ];
    const rumorsEn = [
      "[Winter Meetings] Overseas front offices are reviewing biomechanical data reports.",
      "[Scout Wire] Pacific & MLB clubs are reshuffling 40-man roster budgets.",
      "[Hot Stove] Dominoes are falling across international free agency.",
    ];
    const pool = isKo ? rumorsKo : rumorsEn;
    appendSessionLog(session, `📰 [D-${session.dayLeft}] ${pool[session.dayLeft % pool.length]}`);
  }

  // 5. D-DAY 종료
  if (session.dayLeft <= 0) {
    session.finished = true;
    session.pausedReason = "dday";
    appendSessionLog(
      session,
      isKo
        ? "⏰ [D-DAY 마감] 입찰 창구가 닫혔습니다. 남은 오퍼 중 서명하거나 원 소속팀에 잔류하세요."
        : "⏰ [D-DAY Deadline] Bidding window closed. Sign a remaining offer or stay."
    );
    return { paused: true, reason: "dday" };
  }

  return { paused: Boolean(session.pausedReason), reason: session.pausedReason };
}

export function resolveOverseasChoice(session, player, choiceKey, optionId, rng = Math.random) {
  if (!session) return { ok: false };
  const isKo = getLocale() === "ko";

  if (choiceKey === "media_d20") {
    session.mediaPlayDone = true;
    session.pendingChoice = null;
    session.pausedReason = null;
    if (optionId === "aggressive_pr") {
      const roll = rng();
      if (roll < 0.45) {
        bumpAllOffersPct(session, 10);
        const hasMlb = [...session.activeOffers, ...session.scheduledPool].some((o) => o.league === "mlb");
        if (!hasMlb && session.scoutScore >= 152) {
          const bonusMlb = createDarkHorseOffer(session, player, "mlb", 8, rng);
          if (bonusMlb) session.scheduledPool.push(bonusMlb);
        }
        appendSessionLog(
          session,
          isKo
            ? "📣 [언론 플레이 대성공!] 현지 언론 집중 조명으로 전체 오퍼 금액이 +10% 상승했습니다!"
            : "📣 [Media Surge!] Aggressive PR boosted all overseas offers by +10%!"
        );
        return { ok: true, outcome: "great" };
      }
      if (roll < 0.65) {
        session.withdrawalRiskPerDay = 0.045;
        if (player) player.clubTrust = Math.max(0, (player.clubTrust ?? 50) - 3);
        appendSessionLog(
          session,
          isKo
            ? "😬 [협상 역풍] 무리한 몸값 띄우기 보도로 구단 일각의 오퍼 철회 위험이 상승했습니다."
            : "😬 [Backlash] Aggressive leaks annoyed clubs—withdrawal risk increased."
        );
        return { ok: true, outcome: "bad" };
      }
      appendSessionLog(
        session,
        isKo
          ? "📰 [화제성 확보] 루머 기사가 쏟아졌으나 구단들은 아직 관망세입니다."
          : "📰 [Buzz Only] Headlines circulated, though clubs remain patient."
      );
      return { ok: true, outcome: "ok" };
    }
    session.withdrawalRiskPerDay = 0.015;
    appendSessionLog(
      session,
      isKo
        ? "🤝 [물밑 정공법] 에이전트가 구단들과 조용히 신뢰를 쌓아 오퍼 철회 위험이 절반으로 감소했습니다."
        : "🤝 [Quiet Talks] Steady dialogue cut offer withdrawal risk in half."
    );
    return { ok: true, outcome: "safe" };
  }

  if (choiceKey === "showcase_d11") {
    session.showcaseDone = true;
    session.pendingChoice = null;
    session.pausedReason = null;
    if (optionId === "join_showcase") {
      if (player) {
        player.stamina = Math.max(15, Math.round((player.stamina ?? 80) - 15));
      }
      const roll = rng();
      if (roll < 0.55) {
        bumpAllOffersPct(session, 15);
        const allowMlb = !session.eligibility?.targetLeagues || session.eligibility.targetLeagues.includes("mlb");
        const darkHorse = createDarkHorseOffer(session, player, allowMlb ? "mlb" : "npb", 6, rng);
        if (darkHorse) session.scheduledPool.push(darkHorse);
        appendSessionLog(
          session,
          isKo
            ? "⚡ [쇼케이스 쇼타임!] 스카우트 앞에서 압도적 퍼포먼스를 선보여 오퍼 +15% & 신규 구단 참전!"
            : "⚡ [Showcase Breakout!] Dominant workout sparked +15% offers and a new bidder!"
        );
        return { ok: true, outcome: "great" };
      }
      if (roll < 0.92) {
        bumpAllOffersPct(session, 8);
        appendSessionLog(
          session,
          isKo
            ? "⚾ [무난한 워크아웃] 건강한 몸 상태를 입증하며 제시액이 +8% 보강되었습니다."
            : "⚾ [Solid Workout] Clean showcase bumped active offers by +8%."
        );
        return { ok: true, outcome: "ok" };
      }
      if (player) {
        player.stamina = Math.max(10, Math.round((player.stamina ?? 65) - 10));
      }
      appendSessionLog(
        session,
        isKo
          ? "💦 [피로 누적] 무리한 쇼케이스 일정으로 체력이 소폭 저하되었습니다."
          : "💦 [Fatigue] Heavy showcase workout drained extra stamina."
      );
      return { ok: true, outcome: "bad" };
    }
    appendSessionLog(
      session,
      isKo
        ? "🩺 [서류·메디컬 통과] 무리 없이 비시즌 컨디션을 보존하며 입찰 후반전을 기다립니다."
        : "🩺 [Medical Only] Preserved stamina for the final stretch."
    );
    return { ok: true, outcome: "safe" };
  }

  return { ok: false };
}

export function acceptOverseasOffer(player, offer, { useMlbClause = false } = {}) {
  if (!player || !offer) return { ok: false };
  const clauseApplied = Boolean(useMlbClause && offer.canAttachMlbClause);
  const agreedAnnual = clauseApplied ? Math.round(offer.annualValue * 0.82) : offer.annualValue;

  if (player.stage === "pro1" && !player.kboOriginClubId && player.clubId) {
    player.kboOriginClubId = player.clubId;
  }
  player._overseasResolvedThisSeason = true;

  advanceToNextSeason();

  player.isFaSigned = true;
  if (offer.league === "npb") {
    player.npbSeasons = 0;
    player.npbMlbClause = clauseApplied ? { active: true, minSeasons: 2 } : null;
  } else {
    player.npbMlbClause = null;
  }

  transitionToStage(offer.startStage, offer.teamName, {
    clubId: offer.clubId,
    contractYears: offer.years,
    agreedSalary: agreedAnnual,
  });

  const signingCash = Math.round(agreedAnnual * 0.35);
  player.money = +(Number(player.money ?? 0) + signingCash).toFixed(1);
  addFame(player, offer.league === "mlb" ? 20 : 14);
  state.offseason = null;
  captureSeasonStartSnapshot();

  const isKo = getLocale() === "ko";
  const valStr = formatDualOfferValue(agreedAnnual, offer.league, isKo ? "ko" : "en");
  const clauseTxt = clauseApplied
    ? (isKo ? " (2시즌 뒤 MLB 포스팅 보장 조항 발효)" : " (2Y MLB Posting Guarantee Clause)")
    : "";
  const msg = isKo
    ? `✍️ ${offer.teamName} ${offer.years}년 · 연 ${valStr} 계약 체결!${clauseTxt}`
    : `✍️ Signed with ${offer.teamName} (${offer.years}Y · ${valStr}/yr)!${clauseTxt}`;
  pushLog({ msg, kind: "good" });
  pushToast(msg, "good");

  return {
    ok: true,
    teamName: offer.teamName,
    startStage: offer.startStage,
    agreedAnnual,
    clauseApplied,
  };
}

export function generateKboReturnOffers(player, rng = Math.random) {
  const locale = getLocale();
  const kboPool = getTeamPool("pro1", locale);
  if (!kboPool || kboPool.length === 0) return [];
  const rating = nationalTeamRating(player);
  const bonuses = getEquippedShopBonuses(player);
  const agentMult = 1 + (bonuses.salaryNegotiationBonusPct ?? 0) / 100;
  const originId = player.kboOriginClubId || player.favoriteClubId || kboPool[0].clubId;
  const originClub = kboPool.find((c) => c.clubId === originId) ?? kboPool[0];
  const age = Number(player.age ?? 33);

  const baseSal = Math.round(Math.max(35000, 50000 + (rating - 150) * 1400 + (player.fame ?? 0) * 35) * agentMult);
  const homecomingYears = age >= 36 ? 2 : 4;
  const offers = [
    {
      id: `kbo_return_home_${originClub.clubId}`,
      clubId: originClub.clubId,
      teamName: originClub.name,
      years: homecomingYears,
      annualSalaryManWon: baseSal,
      totalManWon: baseSal * homecomingYears,
      isHomecoming: true,
      hofBonus: 25,
    },
  ];

  const rivals = shufflePick(kboPool.filter((c) => c.clubId !== originClub.clubId), 2, rng);
  rivals.forEach((c, idx) => {
    const years = age >= 36 ? 2 : 3;
    const rivalSal = Math.round(baseSal * (1.12 + rng() * 0.08));
    offers.push({
      id: `kbo_return_${idx}_${c.clubId}`,
      clubId: c.clubId,
      teamName: c.name,
      years,
      annualSalaryManWon: rivalSal,
      totalManWon: rivalSal * years,
      isHomecoming: false,
      hofBonus: 0,
    });
  });

  return offers;
}

export function acceptKboReturnOffer(player, offer) {
  if (!player || !offer) return { ok: false };
  player._kboReturnResolvedThisSeason = true;
  advanceToNextSeason();
  player.isFaSigned = true;
  player.returnedToKbo = true;
  player.npbMlbClause = null;
  if (offer.isHomecoming) {
    player.kboReturnHofBonus = Number(player.kboReturnHofBonus ?? 0) + Number(offer.hofBonus ?? 25);
    addFame(player, 15);
  } else {
    addFame(player, 8);
  }

  transitionToStage("pro1", offer.teamName, {
    clubId: offer.clubId,
    contractYears: offer.years,
    agreedSalary: offer.annualSalaryManWon,
  });

  const signBonus = Math.round(offer.annualSalaryManWon * 0.3);
  player.money = +(Number(player.money ?? 0) + signBonus).toFixed(1);
  state.offseason = null;
  captureSeasonStartSnapshot();

  const isKo = getLocale() === "ko";
  const msg = isKo
    ? `🇰🇷 ${offer.teamName} ${offer.years}년 연 ${offer.annualSalaryManWon.toLocaleString()}만원 KBO 복귀 계약!`
    : `🇰🇷 Returned to KBO (${offer.teamName}, ${offer.years}Y · ${offer.annualSalaryManWon.toLocaleString()} / yr)!`;
  pushLog({ msg, kind: "good" });
  pushToast(msg, "good");
  return { ok: true, teamName: offer.teamName, isHomecoming: Boolean(offer.isHomecoming) };
}
