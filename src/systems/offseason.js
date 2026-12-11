// 시즌 종료 후 휴식기 시스템 — 3단계 흐름.
//
// 흐름:
//   1) 카테고리 선택 (특훈 / 전지훈련 / 일반훈련 / 휴식)
//      → 카테고리 base 효과 즉시 적용 (예: 휴식 = 스태미나/멘탈 회복)
//   2) 카테고리 이벤트 풀에서 1개 랜덤 추출. "이벤트가 발생했다. 진행할까?" yes/no
//      → no 면 base 만으로 끝
//      → yes 면 굴림 (great 20% / ok 70% / bad 10%)
//   3) 결과: 굴림 결과 텍스트 + base + 이벤트 효과 합산 적용
//
// 표시 텍스트는 모두 i18n: offseason.<cat>, offseason.event.<key>.{label,desc,great,ok,bad}.

import { BATTER_STATS, PITCHER_STATS, applyInjury, nationalTeamRating, addFame, getPlayerStatCap } from "./player.js";
import { state } from "../state.js";
import { AUTO_PRESETS } from "./autoTrain.js";

const STAT_MIN = 20;
const OUTCOME_WEIGHTS = { great: 0.20, ok: 0.70, bad: 0.10 };

// 휴식기와 대회 보상에 공통으로 쓰는 빌드 분류. 저장된 선수 정보가 훈련 프리셋보다 우선한다.
function rewardRole(player) {
  const { talent, archetype, role } = player;
  const position = player.position?.toUpperCase();
  if (position === "TWO_WAY" || [talent, archetype, role].includes("two_way")) return "two_way";
  if (["P", "SP", "RP", "CP", "PITCHER"].includes(position)
    || ["pitcher", "fireball", "finesse", "breakerz"].includes(talent)
    || ["fireballer", "finesse_pit"].includes(archetype) || role === "pitcher") return "pitcher";
  if (["batter", "contact", "power", "speedster", "defender"].includes(talent)
    || ["slugger", "technician", "speedster", "defender"].includes(archetype) || role === "batter") return "batter";
  if (talent === "all_round") return "two_way";
  if (position) return "batter";

  const mode = player.autoMode ?? (player === state.player ? state.autoMode : null);
  if (mode === "two_way" || mode === "pitcher") return mode;
  const weights = AUTO_PRESETS[mode]?.statWeights;
  return weights?.velocity > 0 && !weights.contact ? "pitcher" : "batter";
}

// 종목이 다른 보상은 대응 능력치로 지급한다. 예: 휴식의 스태미나·멘탈 → 주력·선구.
const BATTER_TO_PITCHER = { contact: "control", power: "velocity", eye: "mental", speed: "stamina", defense: "breaking" };
const PITCHER_TO_BATTER = Object.fromEntries(Object.entries(BATTER_TO_PITCHER).map(([bat, pit]) => [pit, bat]));
const ROLE_STATS = { batter: BATTER_STATS, pitcher: PITCHER_STATS };

function bump(player, group, stat, delta) {
  const before = player[group]?.[stat];
  if (before === undefined || delta === 0) return null;
  const cap = getPlayerStatCap(player, stat);
  const after = delta > 0
    ? Math.max(before, Math.min(cap, before + delta))
    : Math.min(before, Math.max(STAT_MIN, before + delta));
  player[group][stat] = +after.toFixed(2);
  const actual = +(player[group][stat] - before).toFixed(2);
  return actual ? { group, stat, delta: actual } : null;
}

export { bumpMany as applyRoleStatChanges };

function bumpMany(player, list, twoWayRole = "two_way") {
  const playerRole = rewardRole(player);
  const role = playerRole === "two_way" ? twoWayRole : playerRole;
  const deltas = { batter: {}, pitcher: {} };
  // 원래 보상은 0.1점 단위다. 0.01점 단위로 나누면 반올림 없이 반씩 지급할 수 있다.
  for (const [group, stat, delta] of list) {
    const bat = group === "batter" ? stat : PITCHER_TO_BATTER[stat];
    const pit = group === "pitcher" ? stat : BATTER_TO_PITCHER[stat];
    const amount = Math.round(delta * 10) * 10;
    if (role === "two_way") {
      deltas.batter[bat] = (deltas.batter[bat] ?? 0) + amount / 2;
      deltas.pitcher[pit] = (deltas.pitcher[pit] ?? 0) + amount / 2;
    } else {
      const target = role === "batter" ? bat : pit;
      deltas[role][target] = (deltas[role][target] ?? 0) + amount;
    }
  }
  return Object.entries(deltas).flatMap(([group, stats]) => Object.entries(stats)
    .map(([stat, amount]) => bump(player, group, stat, amount / 100)).filter(Boolean));
}

function bumpAll(player, group, delta) {
  return bumpMany(player, ROLE_STATS[group].map(stat => [group, stat, delta]));
}

// 기존 투타 10종의 총량을 전문 선수는 한 그룹에, 이도류는 두 그룹에 나눠 받는다.
export function applyRoleWideReward(player, delta) {
  return bumpAll(player, "batter", delta * 2);
}

function bumpWeakest(player, group, deltas) {
  const weakest = ROLE_STATS[group]
    .filter(stat => Number.isFinite(player[group]?.[stat]))
    .sort((a, b) => player[group][a] - player[group][b])
    .slice(0, deltas.length);
  return weakest.map((stat, index) => bump(player, group, stat, deltas[index])).filter(Boolean);
}

function randStat(group, rng = Math.random) {
  const arr = group === "batter" ? BATTER_STATS : PITCHER_STATS;
  return arr[Math.floor(rng() * arr.length)];
}
function fameBump(player, delta) {
  const actual = addFame(player, delta);
  return { group: "meta", stat: "fame", delta: actual };
}

// ─── 카테고리 ─────────────────────────────────────────────────────
// base: 카테고리 선택 즉시 적용되는 안정적 효과 (이벤트 yes/no 와 무관)
export const OFFSEASON_CATEGORIES = {
  intense: {
    base(player) {
      // 내 빌드 맞춤 특훈 — 역할별 최저 2종에 기존 3점을 배분한다.
      const role = rewardRole(player);
      if (role === "two_way") {
        return [...bumpWeakest(player, "batter", [0.75, 0.75]), ...bumpWeakest(player, "pitcher", [0.75, 0.75])];
      }
      return bumpWeakest(player, role, [1.5, 1.5]);
    },
    pool: ["mad_scientist_pitch", "mad_scientist_bat", "secret_pitch", "extreme_drill", "new_form"],
  },
  camp: {
    base(player) {
      // 전지훈련 base — 역할에 맞춰 총 10점
      return applyRoleWideReward(player, +1);
    },
    pool: ["foreign_coach", "mentor_pitcher", "team_chemistry", "tough_camp", "unfamiliar_env"],
  },
  regular: {
    base(player) {
      return bumpMany(player, [["batter", randStat("batter"), +2], ["pitcher", randStat("pitcher"), +2]]);
    },
    pool: ["new_technique", "rival", "coach_advice", "routine_drill", "night_training"],
  },
  rest: {
    base(player) {
      return bumpMany(player, [["pitcher", "stamina", +3], ["pitcher", "mental", +3]]);
    },
    pool: ["confession", "family_time", "hobby", "short_trip", "quiet_rest"],
  },

  // 고3(grade=3) 시즌 종료 휴식기에서만 노출됨 — UI 에서 조건부로.
  // 청소년 세계대회 (WBSC U-18 야구 월드컵) — 대표팀 차출 시 큰 이벤트.
  youth_worldcup: {
    base(player) {
      // 대표팀 차출 자체로 멘탈 + 명성 보너스
      return [...bumpMany(player, [["pitcher", "mental", +3]]), fameBump(player, +5)];
    },
    pool: ["worldcup_run"],
  },

  // 프로 시즌 중 발동된 국제대회 차출 — 해당 시즌 휴식기를 자동으로 대체.
  // player.pendingTournament.key (olympics/asian_games/wbc/premier12) 에 따라
  // 이벤트가 결정된다. 메달/우승 굴림 결과로 병역 면제가 부여될 수 있다.
  intl_tournament: {
    base(player) {
      return [...bumpMany(player, [["pitcher", "mental", +3]]), fameBump(player, +10)];
    },
    pool: ["olympic_run", "asian_games_run", "wbc_run", "premier12_run"],
  },
};

// 항상 노출되는 기본 카테고리. (youth_worldcup 같은 조건부는 getAvailableCategories 에서 추가)
export const CATEGORY_KEYS = ["intense", "camp", "regular", "rest"];

// 청소년 세계대회(U-18 대표) 차출 기준 — 학년 무관, nationalTeamRating(강한 포지션+양방향) 기준.
// 현실 반영: U-18 국가대표는 전국 고교 최상위. 너프 후 고3 졸업 rating ~85-95 수준이므로,
// 90 이면 잘 큰 상위권 고교생만 차출 (첫 인생 평범한 1·2학년은 진입 불가).
const YOUTH_WORLDCUP_RATING_THRESHOLD = 90;

// ─── 이벤트 정의 — 각 이벤트는 great/ok/bad 3 단계 효과 ───────────
// 이벤트 라벨/설명/결과 텍스트는 i18n. 여기엔 효과만.
export const EVENTS = {
  // ── 특훈 ──
  mad_scientist_pitch: {
    category: "intense",
    role: "pitcher",
    great: (p) => bumpMany(p, [["pitcher","velocity",+12],["pitcher","breaking",+6]], "pitcher"),
    ok:    (p) => bumpMany(p, [["pitcher","velocity",+3]], "pitcher"),
    bad:   (p) => bumpMany(p, [["pitcher","velocity",-3],["pitcher","control",-2]], "pitcher"),
  },
  mad_scientist_bat: {
    category: "intense",
    role: "batter",
    great: (p) => bumpMany(p, [["batter","contact",+12],["batter","power",+6]]),
    ok:    (p) => bumpMany(p, [["batter","contact",+3]]),
    bad:   (p) => bumpMany(p, [["batter","contact",-3],["batter","power",-2]]),
  },
  secret_pitch: {
    category: "intense",
    role: "pitcher",
    great: (p) => bumpMany(p, [["pitcher","breaking",+12],["pitcher","control",+5]]),
    ok:    (p) => bumpMany(p, [["pitcher","breaking",+3]]),
    bad:   (p) => { applyInjury(p, 0.70); return bumpMany(p, [["pitcher","stamina",-3]]); },
  },
  extreme_drill: {
    category: "intense",
    great: (p) => applyRoleWideReward(p, +3),
    ok:    (p) => applyRoleWideReward(p, +1),
    bad:   (p) => applyRoleWideReward(p, -2),
  },
  new_form: {
    category: "intense",
    great: (p) => {
      const group = Math.random() < 0.5 ? "batter" : "pitcher";
      const s = randStat(group);
      return bumpMany(p, [[group, s, +10]]);
    },
    ok: (p) => bumpMany(p, [["pitcher","mental",+2]]),
    bad: (p) => {
      const group = Math.random() < 0.5 ? "batter" : "pitcher";
      const s = randStat(group);
      return bumpMany(p, [[group, s, -4]]);
    },
  },

  // ── 전지훈련 ──
  foreign_coach: {
    category: "camp",
    great: (p) => bumpAll(p, "batter", +4),
    ok:    (p) => bumpAll(p, "batter", +1),
    bad:   (p) => bumpMany(p, [["pitcher","mental",-3]]),
  },
  mentor_pitcher: {
    category: "camp",
    great: (p) => bumpMany(p, [["pitcher","mental",+8],["pitcher","control",+6],["pitcher","breaking",+4]]),
    ok:    (p) => bumpMany(p, [["pitcher","mental",+2]]),
    bad:   (p) => bumpMany(p, [["pitcher","mental",-2]]),
  },
  team_chemistry: {
    category: "camp",
    great: (p) => [...applyRoleWideReward(p, +2), fameBump(p, +5)],
    ok:    (p) => [fameBump(p, +2)],
    bad:   (p) => bumpMany(p, [["pitcher","mental",-3]]),
  },
  tough_camp: {
    category: "camp",
    great: (p) => bumpMany(p, [["pitcher","stamina",+8],["batter","speed",+5]]),
    ok:    (p) => bumpMany(p, [["pitcher","stamina",+2]]),
    bad:   (p) => { applyInjury(p, 0.80); return bumpMany(p, [["batter","speed",-3]]); },
  },
  unfamiliar_env: {
    category: "camp",
    great: (p) => bumpMany(p, [["pitcher","mental",+6],["batter","eye",+4]]),
    ok:    (p) => bumpMany(p, [["pitcher","mental",+1]]),
    bad:   (p) => bumpMany(p, [["pitcher","mental",-4]]),
  },

  // ── 일반훈련 ──
  new_technique: {
    category: "regular",
    great: (p) => {
      const group = Math.random() < 0.5 ? "batter" : "pitcher";
      const s = randStat(group);
      return bumpMany(p, [[group, s, +8]]);
    },
    ok: (p) => {
      const group = Math.random() < 0.5 ? "batter" : "pitcher";
      const s = randStat(group);
      return bumpMany(p, [[group, s, +2]]);
    },
    bad: (p) => bumpMany(p, [["pitcher","mental",-2]]),
  },
  rival: {
    category: "regular",
    great: (p) => bumpMany(p, [["pitcher","mental",+6],["batter","contact",+4]]),
    ok:    (p) => bumpMany(p, [["pitcher","mental",+2]]),
    bad:   (p) => bumpMany(p, [["pitcher","mental",-3]]),
  },
  coach_advice: {
    category: "regular",
    great: (p) => bumpMany(p, [["pitcher","control",+7],["batter","eye",+7]]),
    ok:    (p) => bumpMany(p, [["pitcher","control",+2],["batter","eye",+2]]),
    bad:   (p) => bumpMany(p, [["pitcher","mental",-2]]),
  },
  routine_drill: {
    category: "regular",
    great: (p) => bumpMany(p, [["pitcher","stamina",+5],["batter","defense",+4]]),
    ok:    (p) => bumpMany(p, [["pitcher","stamina",+2]]),
    bad:   (p) => bumpMany(p, [["pitcher","mental",-3]]),
  },
  night_training: {
    category: "regular",
    great: (p) => bumpMany(p, [["batter","power",+6],["pitcher","velocity",+5]]),
    ok:    (p) => bumpMany(p, [["batter","power",+2]]),
    bad:   (p) => bumpMany(p, [["pitcher","stamina",-3]]),
  },

  // ── 휴식 ──
  confession: {
    category: "rest",
    great: (p) => {
      const group = Math.random() < 0.5 ? "batter" : "pitcher";
      return bumpMany(p, [["pitcher","mental",+8], [group, randStat(group), +5]]);
    },
    ok:  (p) => bumpMany(p, [["pitcher","mental",+3]]),
    bad: (p) => applyRoleWideReward(p, -2),
  },
  family_time: {
    category: "rest",
    great: (p) => bumpMany(p, [["pitcher","mental",+6],["batter","eye",+4]]),
    ok:    (p) => bumpMany(p, [["pitcher","mental",+2]]),
    bad:   (p) => bumpMany(p, [["pitcher","mental",-2]]),
  },
  hobby: {
    category: "rest",
    great: (p) => [...bumpMany(p, [["pitcher","mental",+5]]), fameBump(p, +5)],
    ok:    (p) => [fameBump(p, +2)],
    bad:   (p) => applyRoleWideReward(p, -1),
  },
  short_trip: {
    category: "rest",
    great: (p) => bumpMany(p, [["pitcher","mental",+5],["pitcher","stamina",+3],["batter","eye",+3]]),
    ok:    (p) => bumpMany(p, [["pitcher","stamina",+2]]),
    bad:   (p) => bumpMany(p, [["pitcher","stamina",-3]]),
  },
  quiet_rest: {
    category: "rest",
    great: (p) => bumpMany(p, [["pitcher","stamina",+6],["pitcher","mental",+4]]),
    ok:    (p) => bumpMany(p, [["pitcher","stamina",+2]]),
    bad:   (p) => applyRoleWideReward(p, -1),
  },

  // ── 국제대회 (intl_tournament) — 시즌 중 차출된 경우 휴식기 자동 대체 ──
  // 올림픽: 동메달 이상이면 병역 면제. great=금 / ok=동(여전히 면제) / bad=4위 이하.
  olympic_run: {
    category: "intl_tournament",
    great: (p) => {
      p.militaryExempt = { reason: "olympics_gold", year: state.gameDate?.year ?? null };
      return [...applyRoleWideReward(p, +4), fameBump(p, +30)];
    },
    ok: (p) => {
      p.militaryExempt = { reason: "olympics_bronze", year: state.gameDate?.year ?? null };
      return [...applyRoleWideReward(p, +2), fameBump(p, +15)];
    },
    bad: (p) => bumpMany(p, [["pitcher","mental",-3]]),
  },
  // 아시안게임: 금메달이면 병역 면제. great=금(면제) / ok=은·동 / bad=4위 이하.
  asian_games_run: {
    category: "intl_tournament",
    great: (p) => {
      p.militaryExempt = { reason: "asian_games_gold", year: state.gameDate?.year ?? null };
      return [...applyRoleWideReward(p, +3), fameBump(p, +25)];
    },
    ok:  (p) => [...bumpMany(p, [["batter","eye",+2],["pitcher","mental",+3]]), fameBump(p, +10)],
    bad: (p) => bumpMany(p, [["pitcher","mental",-3]]),
  },
  // WBC: 면제 X, 명성/멘탈 위주
  wbc_run: {
    category: "intl_tournament",
    great: (p) => [...applyRoleWideReward(p, +3), fameBump(p, +20)],
    ok:    (p) => [fameBump(p, +8), ...bumpMany(p, [["pitcher","mental",+2]])],
    bad:   (p) => bumpMany(p, [["pitcher","mental",-2]]),
  },
  // 프리미어12: 면제 X
  premier12_run: {
    category: "intl_tournament",
    great: (p) => [...applyRoleWideReward(p, +2), fameBump(p, +15)],
    ok:    (p) => [fameBump(p, +6), ...bumpMany(p, [["pitcher","mental",+1]])],
    bad:   (p) => bumpMany(p, [["pitcher","mental",-2]]),
  },

  // ── 청소년 세계대회 (youth_worldcup) — 고3 시즌 종료 후에만 노출 ──
  worldcup_run: {
    category: "youth_worldcup",
    // 우승 — 능력치 35점 + 명성
    great: (p) => [...applyRoleWideReward(p, +3.5), fameBump(p, +15)],
    ok:    (p) => [...bumpMany(p, [["pitcher","mental",+5], ["batter","eye",+3]]), fameBump(p, +6)],
    bad:   (p) => bumpMany(p, [["pitcher","mental",-4], ["pitcher","stamina",-2]]),
  },
};

// 휴식기 카테고리 풀 — stage / 능력치 / 연도 조건에 따라 가용 카테고리 분기.
// 청소년 세계대회 (WBSC U-18 야구 월드컵):
//   - stage = "high"
//   - 종합 능력치 60 이상 (1학년이라도 잠재력 높으면 조기 발탁)
//   - 격년(홀수년) 개최 → year % 2 === 1
// 프로 단계에서 시즌 중 국제대회 차출 (pendingTournament) 이 있으면 그 카테고리만 노출.
export function getAvailableCategories(player) {
  // 시즌 중 차출된 국제대회가 있으면 다른 옵션 없이 강제 진행
  if (player.pendingTournament) {
    return ["intl_tournament"];
  }

  const list = [...CATEGORY_KEYS];
  const year = state.gameDate?.year;
  const isWorldCupYear = year != null && year % 2 === 1;
  if (
    player.stage === "high"
    && nationalTeamRating(player) >= YOUTH_WORLDCUP_RATING_THRESHOLD
    && isWorldCupYear
  ) {
    list.push("youth_worldcup");
  }
  return list;
}

// pendingTournament.key → 해당 국제대회 이벤트 매핑
const TOURNAMENT_EVENT_MAP = {
  olympics:    "olympic_run",
  asian_games: "asian_games_run",
  wbc:         "wbc_run",
  premier12:   "premier12_run",
};

export function getIntlTournamentKey(eventKey) {
  return Object.keys(TOURNAMENT_EVENT_MAP).find(key => TOURNAMENT_EVENT_MAP[key] === eventKey);
}

// ─── 굴림 + 적용 ─────────────────────────────────────────────────
// 카테고리 base 효과 적용 → eventKey 추출만 (yes/no 결정 전)
export function applyCategoryAndPickEvent(player, categoryKey) {
  const cat = OFFSEASON_CATEGORIES[categoryKey];
  if (!cat) return { baseChanges: [], eventKey: null };
  const baseChanges = cat.base(player) ?? [];

  let eventKey;
  if (categoryKey === "intl_tournament" && player.pendingTournament) {
    // 차출된 국제대회 종류에 맞는 이벤트 직접 매핑
    eventKey = TOURNAMENT_EVENT_MAP[player.pendingTournament.key] ?? "wbc_run";
    player.pendingTournament = null;
  } else {
    const role = rewardRole(player);
    const pool = cat.pool.filter(key => !EVENTS[key].role || role === "two_way" || EVENTS[key].role === role);
    eventKey = pool[Math.floor(Math.random() * pool.length)];
  }
  return { baseChanges, eventKey };
}

// 이벤트 yes — 굴림 후 효과 적용
export function rollEventOutcome(rng = Math.random) {
  const r = rng();
  let acc = 0;
  for (const kind of ["great", "ok", "bad"]) {
    acc += OUTCOME_WEIGHTS[kind];
    if (r < acc) return kind;
  }
  return "ok";
}

// forcedOutcome: 주어지면 난수 굴림 대신 그 결과(great/ok/bad)를 적용 —
//   국제대회/청소년월드컵은 실제 브래킷 시뮬 등수로 결정된 outcome 을 넘긴다.
export function applyEventChoice(player, eventKey, forcedOutcome = null) {
  const ev = EVENTS[eventKey];
  if (!ev) return { outcomeKind: "ok", changes: [] };
  const outcomeKind = (forcedOutcome === "great" || forcedOutcome === "ok" || forcedOutcome === "bad")
    ? forcedOutcome
    : rollEventOutcome();
  const changes = (ev[outcomeKind](player)) ?? [];
  return { outcomeKind, changes };
}

// 실제 토너먼트 시뮬로 결과를 정하는 이벤트(국제대회·청소년월드컵) 여부 —
// 휴식기 UI 가 난수 대신 브래킷 결과를 forcedOutcome 으로 넘길지 판단.
export function isTournamentEvent(eventKey) {
  const ev = EVENTS[eventKey];
  return !!ev && (ev.category === "intl_tournament" || ev.category === "youth_worldcup");
}
