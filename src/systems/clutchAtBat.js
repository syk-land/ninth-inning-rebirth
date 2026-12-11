// 9th-Inning Clutch Decision System (25 interactive 4-choice scenarios).
// Pure browser ES module.

import { getMasterDb } from "../data/dataLoader.js";
import { getLocale, t } from "../i18n/index.js";
import { statScale } from "./player.js";
import { evaluateMatchupTraitModifiers } from "./traitEffects.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const STYLE_EN_FALLBACK = {
  power_ambush: { label: "Power Ambush Swing", winPlay: "Crushed deep into the night for extra bases!", losePlay: "Swung over high heat for a clutch strikeout." },
  contact_line: { label: "Clutch Line Drive", winPlay: "Sharp line drive sliced into the gap!", losePlay: "Rolled over into a routine groundout." },
  speed_bunt: { label: "Surprise Bunt", winPlay: "Placed down the line and beat the throw cleanly!", losePlay: "Popped the bunt attempt into foul territory." },
  eye_walk: { label: "Work ABS Edge / Walk", winPlay: "Spotted the borderline pitch and worked a huge walk!", losePlay: "Caught looking on an ABS edge strike." },
  power_fastball: { label: "Challenge High Fastball", winPlay: "Painted the upper rail at max velocity for a strikeout!", losePlay: "Mistake middle-in turned into a loud extra-base hit!" },
  breaking_chase: { label: "Sharp Breaking Chase", winPlay: "Broke a filthy slider off the plate for a swing-and-miss!", losePlay: "Hung the breaker and paid the price." },
  paint_corner: { label: "Paint ABS Corner", winPlay: "Clipped the black of the ABS zone for strike three!", losePlay: "Just missed the zone and walked the tying run." },
  intentional_setup: { label: "Setup Double Play / IBB", winPlay: "Induced a twin-killing grounder to escape the jam!", losePlay: "Could not keep it on the ground; runner scores." },
};

export function describeClutchOption(option, { outs, runners }) {
  let descKey;
  if (option.styleKey === "speed_bunt") {
    descKey = runners?.[2] && outs < 2 ? "squeeze" : "bunt";
  } else if (option.styleKey === "eye_walk") {
    descKey = runners?.[0] && runners[1] && runners[2] ? "forceInRun" : "walk";
  }
  if (getLocale() === "ko") {
    return `${option.labelKo} — ${descKey ? t("clutchOption." + descKey) : option.riskDescKo}`;
  }
  const label = option.styleKey.replace(/_/g, " ").toUpperCase();
  const odds = Math.round((option.baseSuccessProb || 0.35) * 100);
  return `${label} (${odds}% base)${descKey ? " — " + t("clutchOption." + descKey) : ""}`;
}

export const PAST_LIFE_NEMESIS_CLUTCH_IDS = new Set([
  "cl_bat_04_nemesis_closer_showdown",
  "cl_pit_16_nemesis_slugger_rematch",
]);

export function isPastLifeClutchScenario(s) {
  if (!s) return false;
  if (PAST_LIFE_NEMESIS_CLUTCH_IDS.has(s.id)) return true;
  return /nemesis/i.test(String(s.id || ""))
    || /전생/.test(String(s.titleKo || ""))
    || /전생/.test(String(s.situationKo || ""));
}

const DERBY_BY_CLUB_ID = {
  kbo_seoul_jamsil_red: "잠실 더비",
  kbo_seoul_jamsil_navy: "잠실 더비",
  kbo_busan: "낙동강 더비",
  kbo_changwon: "낙동강 더비",
  kbo_gwangju: "달빛 더비",
  kbo_daegu: "달빛 더비",
  kbo_incheon: "수도권 더비",
  kbo_suwon: "수도권 더비",
};

const EXCLUDED_PRO2_SANGMU_PATTERNS = /ks_game7|ag_final|pro1_debut|rival_derby|drought_breaker|hs_national/i;
const POSTSEASON_OR_INTL_CLUTCH_PATTERNS = /ks_game7|ws_game7|world_series_game7|ag_final|futures_final/i;
const DEBUT_CLUTCH_PATTERNS = /pro1_debut|mlb_debut|mlb_callup/i;

const KBO_ONLY_CLUTCH_PATTERNS = /ks_game7|rival_derby|drought_breaker|ag_final|pro1_debut/i;
const MLB_ONLY_CLUTCH_PATTERNS = /mlb_debut|mlb_callup|ws_game7|world_series/i;
const SANGMU_ONLY_CLUTCH_PATTERNS = /sangmu|futures_final/i;

// 리그 전용 시나리오가 다른 리그 선수에게 노출되지 않도록 차단 (NPB 등 스코프 미매핑 단계 포함)
function isLeagueAllowed(s, stage) {
  const id = String(s?.id || "");
  const isMlb = typeof stage === "string" && (stage === "mlb" || stage.startsWith("mlb_"));
  if (MLB_ONLY_CLUTCH_PATTERNS.test(id) && !isMlb) return false;
  if (KBO_ONLY_CLUTCH_PATTERNS.test(id) && stage && stage !== "pro1") return false;
  if (SANGMU_ONLY_CLUTCH_PATTERNS.test(id) && stage && stage !== "sangmu") return false;
  return true;
}

function resolveDerbyLabel(clubId) {
  if (!clubId) return "라이벌 더비";
  return DERBY_BY_CLUB_ID[clubId] || "라이벌 더비";
}

function isHighOnlyScenario(s) {
  if (!s) return false;
  if (s.id === "cl_bat_06_hs_national_final_9th") return true;
  return Array.isArray(s.stageScope) && s.stageScope.length === 1 && s.stageScope[0] === "high";
}

export function pickClutchScenario(context = {}, rng = Math.random) {
  const db = getMasterDb();
  const list = db?.events?.clutchScenarios ?? [];
  if (list.length === 0) return null;

  const allowPastLife = Boolean(context.allowPastLifeNemesis);
  const baseList = allowPastLife ? list : list.filter((s) => !isPastLifeClutchScenario(s));
  if (baseList.length === 0) return null;

  const stage = context.stage ?? null;
  const role = context.role ?? null;
  const isHigh = stage === "high";
  const isPro2OrSangmu = stage === "pro2" || stage === "sangmu";

  const isPostseasonOrIntl = Boolean(context.isPostseason || context.isIntl);
  const proSeasons = Number(context.proSeasons ?? 0);

  let candidates = baseList.filter((s) => {
    if (role && s.role && s.role !== role) return false;
    if (!isLeagueAllowed(s, stage)) return false;
    // 고교 전용 시나리오는 오직 high 단계에서만 노출 (프로 2군/상무/1군 혼입 차단)
    if (!isHigh && isHighOnlyScenario(s)) return false;
    // 정규시즌 일반 경기에서는 한국시리즈/월드시리즈/아시안게임 결승 시나리오 제외
    if (!isPostseasonOrIntl && POSTSEASON_OR_INTL_CLUTCH_PATTERNS.test(String(s.id || ""))) return false;
    // 데뷔/콜업 클러치는 해당 단계 초반(프로 1년차 이하)에만 노출
    if (proSeasons > 1 && DEBUT_CLUTCH_PATTERNS.test(String(s.id || ""))) return false;

    if (stage && Array.isArray(s.stageScope)) {
      if (isPro2OrSangmu) {
        if (s.stageScope.includes(stage)) return true;
        if (EXCLUDED_PRO2_SANGMU_PATTERNS.test(String(s.id || ""))) return false;
        return s.stageScope.includes("pro1");
      }
      if (!s.stageScope.includes(stage)) {
        const mapped = stage === "univ" ? "high"
          : stage.startsWith("mlb_") ? "mlb"
          : (stage === "npb" || stage === "npb2") ? "pro1"
          : stage;
        if (stage === "univ" && isHighOnlyScenario(s)) return false;
        if (!s.stageScope.includes(mapped)) return false;
      }
    }
    return true;
  });

  if (candidates.length === 0) {
    const safePool = baseList.filter((s) => {
      if (!isHigh && isHighOnlyScenario(s)) return false;
      if (!isLeagueAllowed(s, stage)) return false;
      if (!isPostseasonOrIntl && POSTSEASON_OR_INTL_CLUTCH_PATTERNS.test(String(s.id || ""))) return false;
      if (proSeasons > 1 && DEBUT_CLUTCH_PATTERNS.test(String(s.id || ""))) return false;
      return true;
    });
    candidates = role ? safePool.filter((s) => s.role === role) : safePool;
    if (candidates.length === 0) candidates = safePool;
    if (candidates.length === 0) return null;
  }

  const raw = candidates[Math.floor(rng() * candidates.length)];
  if (!raw) return null;
  const picked = { ...raw };
  if (picked.id === "cl_bat_08_rival_derby_walkoff" && typeof picked.situationKo === "string") {
    const derbyLabel = resolveDerbyLabel(context.clubId);
    picked.situationKo = picked.situationKo.replaceAll("잠실·낙동강 라이벌 더비", derbyLabel);
  }
  return picked;
}

export function normalizeClutchOutcome(outcomeType) {
  if (outcomeType === "SV_K") return "K";
  if (outcomeType === "BS_HR") return "HR";
  return ["K", "OUT", "DP", "SF", "E", "BB", "HBP", "1B", "2B", "3B", "HR"].includes(outcomeType)
    ? outcomeType
    : "OUT";
}

export function rollClutchFallback(player, role, rng = Math.random) {
  const pitcher = role === "pitcher";
  const ratings = pitcher ? player.pitcher : player.batter;
  const skill = pitcher
    ? (ratings.velocity + ratings.control + ratings.breaking) / 3
    : ratings.contact * 0.5 + ratings.power * 0.25 + ratings.eye * 0.25;
  const progress = clamp((skill - 40) / 160, 0, 1);
  const chance = (pitcher ? 0.35 : 0.30) + progress * 0.15;
  return rng() < chance ? (pitcher ? "K" : "1B") : (pitcher ? "1B" : "OUT");
}

function readStatValue(player, key) {
  if (!player || !key) return 50;
  if (player.batter && player.batter[key] != null) return Number(player.batter[key]);
  if (player.pitcher && player.pitcher[key] != null) return Number(player.pitcher[key]);
  if (player.stats && player.stats[key] != null) return Number(player.stats[key]);
  return 50;
}

export function resolveClutchDecision(scenario, optionId, player, rival = null, rng = Math.random, locale = "en") {
  if (!scenario || !Array.isArray(scenario.tacticalOptions) || scenario.tacticalOptions.length === 0) {
    return {
      success: false,
      prob: 0.5,
      outcomeType: "OUT",
      statDelta: {},
      fameDelta: 0,
      audioCue: "out",
      headline: "",
      playByPlay: "",
    };
  }

  const opt = scenario.tacticalOptions.find((o) => o.id === optionId) ?? scenario.tacticalOptions[0];
  const matrix = scenario.successMatrix?.[opt.id] ?? {};

  let prob = Number(opt.baseSuccessProb ?? 0.35);

  if (matrix.statWeights && typeof matrix.statWeights === "object") {
    const scale = statScale(player?.stage);
    for (const [statKey, weight] of Object.entries(matrix.statWeights)) {
      const val = readStatValue(player, statKey);
      // Catalog weights are calibrated near OVR 50..200; blend smoothly without blowing past 0.95
      prob += (val - 50 * scale * 0.5) * Number(weight || 0) * 0.65;
    }
  }

  const playerTraits = new Set([
    ...(player?.catalogTraits ?? []),
    ...(player?.traits ?? []),
  ]);
  for (const traitId of matrix.bonusTraits ?? []) {
    if (playerTraits.has(traitId)) prob += 0.065;
  }

  // Integrate matchup trait modifiers and rival difficulty if present
  const mods = evaluateMatchupTraitModifiers(
    scenario.role === "batter" ? player : rival,
    scenario.role === "pitcher" ? player : rival,
    {
      inning: scenario.inning ?? 9,
      leadDiff: scenario.scoreDiff ?? -1,
      runners: scenario.runners ?? [false, false, false],
      isBorderline: opt.styleKey === "eye_walk" || opt.styleKey === "paint_corner",
      isNemesis: Boolean(rival?.id),
    }
  );
  if (scenario.role === "batter") {
    prob += (mods.inPlayHitAddPct + mods.hrAddPct * 0.5) * 0.008;
  } else {
    prob += (mods.kAddPct - mods.inPlayHitAddPct * 0.7) * 0.008;
  }

  if (rival?.stats) {
    const oppVals = Object.values(rival.stats).map(Number).filter(Number.isFinite);
    if (oppVals.length > 0) {
      const avgOpp = oppVals.reduce((a, b) => a + b, 0) / oppVals.length;
      prob -= clamp((avgOpp - 90) * 0.0009, -0.05, 0.12);
    }
  }

  prob = clamp(prob, 0.08, 0.92);
  const roll = rng();
  const success = roll < prob;

  let outcomeType = "OUT";
  let audioCue = "out";
  if (scenario.role === "pitcher") {
    if (success) {
      outcomeType = opt.rewardOutcome === "IBB_THEN_FORCEOUT" ? "DP" : "SV_K";
      audioCue = opt.styleKey === "paint_corner" ? "absBeep" : "strikeoutSiren";
    } else {
      outcomeType = opt.styleKey === "power_fastball" || opt.styleKey === "breaking_chase" ? "BS_HR" : "BB";
      audioCue = outcomeType === "BS_HR" ? "brokenBat" : "crowd";
    }
  } else {
    if (success) {
      switch (opt.rewardOutcome) {
        case "HR_OR_DOUBLE":
          outcomeType = roll < prob * 0.55 ? "HR" : "2B";
          audioCue = outcomeType === "HR" ? "hrFanfare" : "batCrack";
          break;
        case "WALK_OR_MEATBALL_HIT":
          outcomeType = opt.styleKey === "eye_walk" && roll < prob * 0.65 ? "BB" : "1B";
          audioCue = outcomeType === "BB" ? "absBeep" : "batCrack";
          break;
        case "SQUEEZE_OR_INFIELD_HIT":
        case "RBI_SINGLE":
        default:
          outcomeType = "1B";
          audioCue = "batCrack";
          break;
      }
    } else {
      outcomeType = opt.styleKey === "power_ambush" || opt.styleKey === "eye_walk" ? "K" : "OUT";
      audioCue = outcomeType === "K" ? "strikeoutSiren" : "brokenBat";
    }
  }

  const statDelta = {};
  if (success) {
    if (scenario.role === "pitcher") {
      statDelta.mental = 2;
      statDelta.control = 1;
    } else {
      statDelta.contact = 1;
      if (outcomeType === "HR" || outcomeType === "2B") statDelta.power = 2;
      if (outcomeType === "BB") statDelta.eye = 2;
    }
  } else {
    statDelta.mental = 0.5;
  }

  const fameDelta = success ? 6 : -1;
  const fallback = STYLE_EN_FALLBACK[opt.styleKey] || {
    label: opt.labelEn || opt.styleKey || "Clutch Play",
    winPlay: "Delivered in the clutch!",
    losePlay: "Came up short in the big spot.",
  };

  const isKo = locale === "ko";
  let rawHeadline = isKo
    ? (success ? (scenario.heroHeadlineKo || scenario.titleKo) : (scenario.failHeadlineKo || scenario.titleKo))
    : `${scenario.titleEn || fallback.label}: ${success ? "CLUTCH HERO" : "HEARTBREAK"} (${outcomeType})`;

  // P0-2: 단타/볼넷/2루타 성공 시 "솔로포/홈런" 헤드라인 모순 보정
  if (isKo && success && outcomeType !== "HR" && /(솔로포|만루포|홈런|축포)/.test(rawHeadline)) {
    const hitWord = outcomeType === "2B" ? "극적인 2루타"
      : outcomeType === "BB" ? "천금 같은 볼넷"
      : "결정적 적시타";
    rawHeadline = rawHeadline.replace(/(동점\s*)?(솔로포|만루포|홈런|축포)/g, hitWord);
  }

  // P0-1: {playerName}, {clubName}, {rivalName} 미치환 토큰 완전 바인딩
  const pName = player?.name || (isKo ? "주인공" : "Player");
  const cName = player?.teamName || (isKo ? "우리 팀" : "Our Club");
  const rName = isKo
    ? (rival?.nameKo || rival?.nameEn || "상대 에이스")
    : (rival?.nameEn || rival?.nameKo || "Rival");
  const headline = String(rawHeadline || "")
    .replaceAll("{playerName}", pName)
    .replaceAll("{clubName}", cName)
    .replaceAll("{rivalName}", rName);

  const outcomeKoMap = {
    HR: "홈런",
    "2B": "2루타",
    "1B": "안타",
    BB: "볼넷",
    DP: "병살",
    SV_K: "삼진",
    K: "삼진",
    OUT: "범타",
    BS_HR: "피홈런",
  };
  const outcomeTag = isKo ? (outcomeKoMap[outcomeType] || outcomeType) : outcomeType;
  const playByPlay = isKo
    ? `${opt.labelKo} -> ${success ? "성공!" : "실패"} [${outcomeTag}] (${Math.round(prob * 100)}%)`
    : `${fallback.label}: ${success ? fallback.winPlay : fallback.losePlay} [${outcomeTag}] (${Math.round(prob * 100)}%)`;

  const absTelemetry = {
    xNorm: +(rng() * 1.4 - 0.7).toFixed(2),
    zNorm: +(rng() * 1.4 - 0.7).toFixed(2),
    isStrike: outcomeType === "SV_K" || outcomeType === "K" || opt.styleKey === "paint_corner",
    isBorderlineClip: opt.styleKey === "paint_corner" || opt.styleKey === "eye_walk",
  };

  return {
    success,
    prob: +prob.toFixed(4),
    outcomeType,
    statDelta,
    fameDelta,
    audioCue,
    headline,
    playByPlay,
    absTelemetry,
  };
}
