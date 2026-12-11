// 시즌 중 (in-season) 이벤트 일반화 메커니즘
//
// 사용 케이스:
//   - 청소년 세계대회 (현재는 휴식기 카테고리지만, 시즌 중으로 이동 가능)
//   - 프로 시즌 중 올스타전 (7월)
//   - 올림픽 (4년 주기, 시즌 중단)
//   - WBC (3-4년 주기, 시즌 전 또는 중)
//   - 아시안게임 (4년 주기)
//
// 흐름:
//   1. 매 주 endWeek 후 checkScheduledEvents 호출
//   2. 트리거 만족하는 이벤트 →
//        type="toast"  : apply(player) 즉시 실행 + pushToast
//        type="modal"  : state.pendingEvents 큐에 적재 → UI 처리
//   3. UI 가 pendingEvents 첫 항목을 처리 (모달) → 처리 후 큐에서 제거
//
// 같은 이벤트 중복 발동 방지: player.processedEvents[year-key] = true.

import { state, pushToast } from "../state.js";
import { t, getLocale } from "../i18n/index.js";
import { BATTER_STATS, PITCHER_STATS, getPlayerStatCap, addFame, nationalTeamRating, applyInjury, calculateOps, formatBaseballRate } from "./player.js";
import { simulateGame } from "./simulator.js";
import { createRoster } from "./npc.js";
import { getPlayerTeam } from "./league.js";
import { getMasterDb } from "../data/dataLoader.js";
import { getClubById } from "../data/teams.js";

const STAT_MIN = 20;

// ─── 대표팀/올스타 선발 기준 ──────────────────────────────────────
// 현실 반영: 국제대회(국가대표)는 "현재 실력" 만으로 선발 — 누적 명성과 무관.
//   → 기량 정체 시 못 가고, 노장이라도 실력 떨어지면 자연 탈락.
// 선발 지표 = nationalTeamRating: 강한 포지션(타자/투수) 기준 + 양방향 프리미엄.
//   특화 선수는 강한 쪽으로, 양방향 선수는 가산점으로 평가 (실제 대표팀 선발 방식).
// rating 스케일(너프 후): 프로 신인 ~95, 전성기 양방향 ~196, 특화 만렙 ~165.
// 난이도 순서대로 임계 차등 (AG < P12 < WBC < 올림픽).
// 첫 인생 피크 rating 분포 ~150~181 (median ~162) 기준 — 강한 커리어는 닿고 평범하면 미달.
const SELECT_RATING = {
  asian_games: 135,  // 아시안게임 — 상대적으로 진입 빠름 (어린 선수/와일드카드 포함)
  premier12:   148,
  wbc:         158,
  olympics:    165,  // 올림픽 — 최상위 (상위권 커리어만)
};
const ALLSTAR_RATING_MIN = 120;  // 올스타 실력 하한 (리그 상위)
const ALLSTAR_FAME_MIN = 200;    // 올스타 명성 하한 (인지도 — 인기 투표 성격)

function bump(player, group, stat, delta) {
  const cap = getPlayerStatCap(player, stat);
  if (player[group]?.[stat] === undefined) return;
  player[group][stat] = +Math.max(STAT_MIN, Math.min(cap, player[group][stat] + delta)).toFixed(1);
}
function fameUp(player, delta) {
  addFame(player, delta);
}

// 프로 단계 (KBO 1군/NPB 1군/MLB) — 대표팀 선출 조건 공통
function isProStage(stage) {
  return stage === "pro1" || stage === "npb" || stage === "mlb";
}

export function allStarSelection(player) {
  const stats = player?.seasonStats;
  if (!stats) return null;

  const { pa = 0, ab = 0, h = 0, hr = 0 } = stats;
  const ops = calculateOps(stats);
  if (hr >= 15 || (pa >= 120 && ops + Number.EPSILON >= 0.850)) {
    const avg = ab > 0 ? formatBaseballRate(h / ab) : "—";
    const opsText = formatBaseballRate(ops);
    return {
      reasonKo: `타율 ${avg} · ${hr}홈런 · OPS ${opsText}`,
      reasonEn: `AVG ${avg} · ${hr} HR · OPS ${opsText}`,
    };
  }

  const ip = stats.ipOuts == null ? stats.ip ?? 0 : stats.ipOuts / 3;
  const era = ip > 0 ? (stats.er ?? 0) * 9 / ip : Infinity;
  const { w = 0, sv = 0 } = stats;
  if (ip >= 45 && era <= 3.30) {
    return {
      reasonKo: `평균자책 ${era.toFixed(2)} · ${w}승`,
      reasonEn: `ERA ${era.toFixed(2)} · ${w} W`,
    };
  }
  if (sv >= 15) return { reasonKo: `${sv}세이브`, reasonEn: `${sv} SV` };
  if (w >= 9) return { reasonKo: `${w}승`, reasonEn: `${w} W` };
  return null;
}

// 등록된 이벤트 카탈로그.
// type="toast" 는 apply 즉시 실행 + 토스트.
// type="modal" 은 큐에 적재 → UI 가 별도 모달 처리.
export const SEASON_EVENTS = [
  // 올스타전 — KBO/NPB/MLB, 7월 중순. 명성·기량·시즌 성적 기준.
  // 라이브 모달 — 보상은 모달 종료 후 UI 가 applyAllStarReward 호출.
  {
    key: "all_star",
    type: "modal",
    handlerKey: "allStarLive",
    canReplaceOffseason: false,
    trigger(player, gameDate) {
      return isProStage(player.stage)
        && gameDate.month === 7
        && gameDate.dayOfMonth >= 8 && gameDate.dayOfMonth <= 18
        && (player.fame ?? 0) >= ALLSTAR_FAME_MIN
        && nationalTeamRating(player) >= ALLSTAR_RATING_MIN
        && allStarSelection(player) !== null;
    },
    payload: allStarSelection,
  },

  // NPB 스플리터/포크볼 클리닉 (5월, 일본 무대 특화 기술 습득)
  {
    key: "npb_splitter_clinic",
    type: "toast",
    toastKey: "seasonEvent.npbSplitterClinicToast",
    canReplaceOffseason: false,
    trigger(player, gameDate) {
      return (player.stage === "npb" || player.stage === "npb2")
        && gameDate.month === 5
        && gameDate.dayOfMonth >= 5 && gameDate.dayOfMonth <= 18;
    },
    apply(player) {
      bump(player, "pitcher", "breaking", 3);
      bump(player, "pitcher", "control", 2);
      bump(player, "batter", "eye", 3);
      bump(player, "batter", "contact", 2);
      fameUp(player, 4);
    },
  },

  // NPB 1,000개 펑고 수비·멘탈 특훈 (6월)
  {
    key: "npb_fungo_camp",
    type: "toast",
    toastKey: "seasonEvent.npbFungoCampToast",
    canReplaceOffseason: false,
    trigger(player, gameDate) {
      return (player.stage === "npb" || player.stage === "npb2")
        && gameDate.month === 6
        && gameDate.dayOfMonth >= 5 && gameDate.dayOfMonth <= 18;
    },
    apply(player) {
      bump(player, "batter", "defense", 3);
      bump(player, "pitcher", "mental", 2);
      fameUp(player, 3);
    },
  },

  // 올스타전 보상 — UI 가 라이브 모달 종료 후 호출.
  // (apply 가 SEASON_EVENTS 의 일부가 아니라 별도 export 함수로 빼서 모달 종료 시점에 부여)

  // WBC — 4년 주기, 3월 초. KBO/NPB/MLB. 대표팀 참가 선택.
  {
    key: "wbc",
    type: "modal",
    handlerKey: "intlTournamentLive",
    canReplaceOffseason: true,
    trigger(player, gameDate) {
      return isProStage(player.stage)
        && gameDate.month === 3
        && gameDate.dayOfMonth <= 14
        && gameDate.year % 4 === 2
        && nationalTeamRating(player) >= SELECT_RATING.wbc;
    },
    // 참가 시 명성 지급. 능력치·메달·병역 면제는 휴식기 브래킷 결과로 결정.
    apply(player) {
      fameUp(player, 8);
    },
  },

  // 올림픽 — 4년 주기 짝수년, 7-8월. KBO/MLB. 동메달 이상이면 병역 면제.
  {
    key: "olympics",
    type: "modal",
    handlerKey: "intlTournamentLive",
    canReplaceOffseason: true,
    trigger(player, gameDate) {
      return isProStage(player.stage)
        && (gameDate.month === 7 || gameDate.month === 8)
        && gameDate.year % 4 === 0
        && nationalTeamRating(player) >= SELECT_RATING.olympics;
    },
    apply(player) {
      fameUp(player, 10);
    },
  },

  // 아시안게임 — 4년 주기 (올림픽 사이), 9월. KBO. 금메달이면 병역 면제.
  {
    key: "asian_games",
    type: "modal",
    handlerKey: "intlTournamentLive",
    canReplaceOffseason: true,
    trigger(player, gameDate) {
      return player.stage === "pro1"
        && gameDate.month === 9
        && gameDate.dayOfMonth <= 14
        && gameDate.year % 4 === 2
        && nationalTeamRating(player) >= SELECT_RATING.asian_games;
    },
    apply(player) {
      fameUp(player, 6);
    },
  },

  // 프리미어12 — 4년 주기, 11월. 면제 X.
  {
    key: "premier12",
    type: "modal",
    handlerKey: "intlTournamentLive",
    canReplaceOffseason: true,
    trigger(player, gameDate) {
      return isProStage(player.stage)
        && gameDate.month === 11
        && gameDate.year % 4 === 3
        && nationalTeamRating(player) >= SELECT_RATING.premier12;
    },
    apply(player) {
      fameUp(player, 5);
    },
  },
];

// 시즌 종료 직후 (휴식기 진입 전) 호출 — 시뮬 캘린더가 9월 초에 끝나서 시즌 중에 발화 못한
// 비시즌 국제대회 (9월 아시안게임 / 11월 프리미어12) 를 별도로 큐에 적재.
// processedEvents 가드로 시즌 중 이미 트리거된 경우는 중복 적재 안 됨.
export function checkOffseasonEvents(player, year) {
  if (!player || !isProStage(player.stage)) return;
  player.processedEvents = player.processedEvents ?? {};
  if (!state.pendingEvents) state.pendingEvents = [];

  // 아시안게임 — KBO 1군 + year %4==2 + fame 50+. 영어 버전은 제외.
  const agKey = `${year}-asian_games`;
  if (getLocale() !== "en"
      && !player.processedEvents[agKey]
      && year % 4 === 2
      && player.stage === "pro1"
      && nationalTeamRating(player) >= SELECT_RATING.asian_games) {
    player.processedEvents[agKey] = true;
    state.pendingEvents.push({ key: "asian_games", type: "modal", handlerKey: "intlTournamentLive", year });
  }

  // 프리미어12 — pro1/mlb + year %4==3 + fame 50+. 시즌 캘린더가 11월 도달 안 해서 항상 여기서만 발화.
  const p12Key = `${year}-premier12`;
  if (!player.processedEvents[p12Key]
      && year % 4 === 3
      && nationalTeamRating(player) >= SELECT_RATING.premier12) {
    player.processedEvents[p12Key] = true;
    state.pendingEvents.push({ key: "premier12", type: "modal", handlerKey: "intlTournamentLive", year });
  }
}

function hasActualRetiredNumberRecord(meta) {
  const hor = meta?.hallOfRecords;
  if (!hor || typeof hor !== "object") return false;
  return Object.values(hor).some((rec) => Array.isArray(rec?.retiredNumbers) && rec.retiredNumbers.length > 0);
}

function syncPastLifeMentorPoolAndPending(player) {
  const meta = state.regression;
  const hasRetired = hasActualRetiredNumberRecord(meta);
  const retiredRe = /영구결번|retired[_\s-]?number/i;
  const hsGradeVariants = {
    1: {
      titleKo: "고교 은사로 서 있는 전생의 그림자",
      bodyKo: "입부 첫날 불펜과 배팅 케이지 뒤편, 전생의 기억 속 스승이 조용히 자세를 교정해 준다. \"초반 하체 밸런스만 잡으면 이번 생의 고교 무대는 네 것이다.\"",
      titleEn: "A Familiar Coach at Freshman Camp",
      bodyEn: "On your first week of high school camp, a familiar veteran coach sharpens your lower-body balance.",
    },
    2: {
      titleKo: "더그아웃 구석, 은사의 낡은 스톱워치",
      bodyKo: "2학년 주전 도약을 앞둔 야간 훈련, 은사가 스톱워치를 건네며 말한다. \"힘으로만 밀어붙이던 전생의 버릇을 버려라. 타이밍 하나로 전국대회를 지배할 수 있다.\"",
      titleEn: "The Veteran Coach's Worn Stopwatch",
      bodyEn: "Ahead of your sophomore breakout, your mentor teaches you how to command timing rather than brute force.",
    },
    3: {
      titleKo: "마지막 여름 전야, 은사가 건넨 스카우팅 노트",
      bodyKo: "고3 전국대회와 드래프트를 앞둔 저녁, 은사가 빽빽한 노트를 펼쳐 보인다. \"스카우트들이 모두 네 손끝을 보고 있다. 프로에 가서도 통할 결정구를 지금 완성해라.\"",
      titleEn: "Scouting Notes Before the Final Summer",
      bodyEn: "With pro scouts lining the stands in your senior year, your mentor hands over a notebook for the next level.",
    },
    multi: {
      titleKo: "수많은 회귀 끝에 마주한 은사의 미소",
      bodyKo: "여러 번의 삶을 거쳐 단단해진 눈빛을 본 은사가 미소 짓는다. \"더 가르칠 기초는 없군. 고교 한계를 넘어 프로 1라운드의 문을 직접 부수고 가거라.\"",
      titleEn: "A Knowing Smile Across Lives",
      bodyEn: "Recognizing the poise forged across multiple regressions, your mentor pushes you toward first-round dominance.",
    },
  };
  try {
    const db = getMasterDb();
    const runs = Number(meta?.runs ?? 0);
    const containers = [db?.events, db].filter((c) => c && typeof c === "object");
    for (const container of containers) {
      for (const [k, val] of Object.entries(container)) {
        if (k.startsWith("_all_") || !Array.isArray(val) || val.length === 0) continue;
        // 전생 멘토 전용 풀만 대상으로 한정 (일반 딜레마 풀 오염 원천 차단)
        const isMentorPoolKey = /mentor/i.test(k);
        if (!isMentorPoolKey || Object.isFrozen(container)) continue;
        const backupKey = `_all_${k}`;
        if (!Array.isArray(container[backupKey])) {
          container[backupKey] = val.map((item) => structuredClone(item));
        }
        const grade = Math.min(3, Math.max(1, Number(player?.grade ?? 1)));
        const variant = (runs >= 2 && grade === 2) ? hsGradeVariants.multi : (hsGradeVariants[grade] || hsGradeVariants[1]);
        const filtered = [];
        for (const rawItem of container[backupKey]) {
          if (runs <= 0) continue;
          const blob = `${rawItem.id || ""} ${rawItem.titleKo || rawItem.title || ""} ${rawItem.bodyKo || rawItem.descKo || rawItem.textKo || ""}`;
          if (!hasRetired && (Boolean(rawItem.requiresRetiredNumber) || retiredRe.test(blob))) {
            continue;
          }
          const itemClone = structuredClone(rawItem);
          const isHsMentorItem = /고교 은사|전생의 그림자|hs_mentor|high_mentor/i.test(`${rawItem.id || ""} ${rawItem.titleKo || ""}`);
          if (player?.stage === "high" && isHsMentorItem) {
            if ("titleKo" in itemClone) itemClone.titleKo = variant.titleKo;
            if ("title" in itemClone && typeof itemClone.title === "string" && /[가-힣]/.test(itemClone.title)) itemClone.title = variant.titleKo;
            if ("titleEn" in itemClone) itemClone.titleEn = variant.titleEn;
            for (const bk of ["bodyKo", "descKo", "textKo", "promptKo"]) {
              if (bk in itemClone && typeof itemClone[bk] === "string") itemClone[bk] = variant.bodyKo;
            }
            for (const ek of ["bodyEn", "descEn", "textEn", "promptEn"]) {
              if (ek in itemClone && typeof itemClone[ek] === "string") itemClone[ek] = variant.bodyEn;
            }
          }
          filtered.push(itemClone);
        }
        container[k] = filtered;
      }
    }
  } catch (_) {}
  if (Number(meta?.runs ?? 0) <= 0 && state.pendingMentor) {
    state.pendingMentor = null;
  }
  if (!hasRetired && state.pendingMentor) {
    const mBlob = JSON.stringify(state.pendingMentor);
    if (retiredRe.test(mBlob)) state.pendingMentor = null;
  }
}

// 매 endWeek 후 호출 — 발동 조건 만족하는 이벤트를 처리.
// 같은 이벤트는 같은 연도에 한 번만 발동.
export function checkScheduledEvents(player, gameDate) {
  if (!player || !gameDate) return;
  player.processedEvents = player.processedEvents ?? {};
  if (!state.pendingEvents) state.pendingEvents = [];
  syncPastLifeMentorPoolAndPending(player);

  const hasRetired = hasActualRetiredNumberRecord(state.regression);

  // 선대 레전드 영구결번 등번호 계승 2단계 서사 (언론 압박 → 자격 증명 & 시그니처 금특 전수)
  if (player.succeededPlaque && player.stage !== "high" && player.stage !== "univ" && player.stage !== "sangmu") {
    const plaque = player.succeededPlaque;
    const pastName = plaque.playerName || "선대 레전드";
    const pastWar = plaque.careerWar != null ? plaque.careerWar : "-";
    const num = Number(player.jerseyNumber ?? plaque.jerseyNumber ?? 18);
    const pressureMult = Number(player.mediaExpectationPressure ?? 1.15).toFixed(2);
    const weekIdx = Number(state.season?.weekIndex ?? 0);

    if (!player.processedEvents.heirPressureDone && !state.pendingDilemma && !state.pendingMentor && weekIdx >= 4) {
      player.processedEvents.heirPressureDone = true;
      state.pendingDilemma = {
        event: {
          id: "heir_pressure_stage1",
          category: "media",
          titleKo: `영구결번 #${num}의 무게`,
          titleEn: `Weight of Retired #${num}`,
          storyKo: `선대 레전드 ${pastName}(통산 WAR ${pastWar})의 영구결번 #${num}을 물려받은 첫 시즌, 언론과 팬들의 시선이 집중된다. (기대 압박 ×${pressureMult}) 어떻게 응수할까?`,
          storyEn: `Wearing retired #${num} of club legend ${pastName} (Career WAR ${pastWar}) brings intense media scrutiny (×${pressureMult}). How do you respond?`,
          choices: [
            {
              labelKo: "정면 돌파 — \"선대의 기록을 넘어서겠다\"",
              labelEn: "Embrace the pressure — \"I'll surpass the legend\"",
              greatTextKo: "당당한 선언에 팬들이 열광한다! 명성과 멘탈이 크게 상승했다.",
              greatTextEn: "Fans roar at your bold declaration! Fame and Mental surge.",
              statChanges: { mental: 3 },
              fameDelta: 12,
            },
            {
              labelKo: "묵묵한 실력 증명 — 훈련에만 집중",
              labelEn: "Stay humble and let performance speak",
              greatTextKo: "흔들림 없는 태도에 코칭스태프의 신뢰가 깊어졌다.",
              greatTextEn: "Your steady focus earns deep coaching staff trust.",
              statChanges: { contact: 1.5, control: 1.5, mental: 1.5 },
              fameDelta: 5,
            },
          ],
        },
      };
    } else if (player.processedEvents.heirPressureDone && !player.processedEvents.heirAwakenedDone && !state.pendingMentor && !state.pendingDilemma) {
      const ss = player.seasonStats ?? {};
      const ab = ss.ab ?? 0;
      const avg = ab > 0 ? (ss.h ?? 0) / ab : 0;
      const ip = ss.ip ?? 0;
      const era = ip > 0 ? ((ss.er ?? 0) * 9 / ip) : 99;
      const proven = (ab >= 20 && avg >= 0.300)
        || (ss.hr ?? 0) >= 8
        || (ip >= 20 && era <= 3.00)
        || (ss.w ?? 0) >= 5
        || (player.championships?.length ?? 0) >= 1;
      if (proven) {
        player.processedEvents.heirAwakenedDone = true;
        const sigTrait = plaque.signatureTraitId || "clutch_god_gold";
        player.catalogTraits = Array.isArray(player.catalogTraits) ? player.catalogTraits : [];
        const newlyGranted = !player.catalogTraits.includes(sigTrait);
        if (newlyGranted) player.catalogTraits.push(sigTrait);
        const dbTraits = getMasterDb()?.traits ?? getMasterDb()?.traitsById ?? null;
        const traitDef = Array.isArray(dbTraits)
          ? dbTraits.find((tr) => tr && tr.id === sigTrait)
          : (dbTraits && typeof dbTraits === "object" ? dbTraits[sigTrait] : null);
        const traitNameKo = traitDef?.nameKo || sigTrait;
        const traitNameEn = traitDef?.nameEn || sigTrait;
        state.pendingMentor = {
          event: {
            id: "heir_awakening_stage2",
            titleKo: `동판 앞의 자격 증명 — #${num} 금특 계승`,
            titleEn: `Worthy of #${num} — Signature Trait Inherited`,
            storyKo: `구단 영구결번 동판 앞에서 선대 레전드 ${pastName}의 투지가 온전히 깨어났다! ${newlyGranted ? `선대의 시그니처 금특 [${traitNameKo}]을(를) 직접 전수받았다.` : "선대의 유산이 능력치를 한 단계 끌어올렸다."}`,
            storyEn: `Before ${pastName}'s retired number plaque, you prove yourself worthy and inherit their legacy signature trait [${traitNameEn}]!`,
            statChanges: { mental: 3, contact: 2, power: 2, velocity: 2, control: 2 },
            grantedTraitId: sigTrait,
          },
        };
      }
    }
  }

  for (const ev of SEASON_EVENTS) {
    const seasonKey = `${gameDate.year}-${ev.key}`;
    if (player.processedEvents[seasonKey]) continue;
    if (!hasRetired && /retired[_\s-]?number|영구결번/i.test(String(ev.key || ""))) continue;
    if (!ev.trigger(player, gameDate)) continue;
    player.processedEvents[seasonKey] = true;

    if (ev.type === "toast") {
      if (ev.apply) ev.apply(player);
      // 시즌 휴식기를 이 대회로 대체 — offseason.js 가 player.pendingTournament 를 읽고 분기
      if (ev.canReplaceOffseason) {
        player.pendingTournament = { key: ev.key, year: gameDate.year };
      }
      if (ev.toastKey) pushToast(t(ev.toastKey), "good");
    } else if (ev.type === "modal") {
      state.pendingEvents.push({
        key: ev.key,
        type: ev.type,
        handlerKey: ev.handlerKey,
        year: gameDate.year,
        ...ev.payload?.(player),
      });
    }
  }
}

// UI 가 큐에서 첫 이벤트 꺼냄. 처리는 UI 측의 핸들러 매핑이 담당.
export function nextPendingEvent() {
  if (!state.pendingEvents || state.pendingEvents.length === 0) return null;
  return state.pendingEvents[0];
}

export function clearPendingEvent() {
  if (state.pendingEvents && state.pendingEvents.length > 0) {
    state.pendingEvents.shift();
  }
}

// 올스타전 출장 보상 — 라이브 모달 종료 시 UI 가 호출.
export function applyAllStarReward(player) {
  fameUp(player, 8);
  bump(player, "pitcher", "mental", 2);
  bump(player, "batter", "eye", 1);
}

// 국제대회 (WBC/올림픽/아시안게임/프리미어12) 보상 부여 + 휴식기 대체 효과.
// 대표팀 참가를 수락할 때 UI 가 호출.
export function applyIntlTournamentReward(player, eventKey, year) {
  const ev = SEASON_EVENTS.find(e => e.key === eventKey);
  if (!ev) return;
  if (ev.apply) ev.apply(player);
  // canReplaceOffseason 면 휴식기에서 intl_tournament 카테고리로 대체 (offseason.js 가 읽음)
  if (ev.canReplaceOffseason) {
    player.pendingTournament = { key: eventKey, year };
  }
}

// ─── 국제대회 브래킷 시뮬레이션 (실제 경기 결과로 메달 결정) ──────────
// 대표팀(본인+NPC) vs 상대국을 8강→4강→결승(+동메달전)으로 자동 시뮬.
// 상대 강도는 라운드별 상승. 본인 능력치가 라인업/마운드에 반영돼 강한 선수일수록 메달 확률↑.
// 반환: { placement: "gold|silver|bronze|none", rounds: [{round, my, opp, won}], outcomeKind }
//   outcomeKind 는 기존 보상 매핑용 — 금→great / 은·동→ok / 노메달→bad.

// 대표팀 NPC 기본 강도 — 본인이 이 위에 얹혀 라인업/마운드를 강화. 상대는 라운드별로 강해진다.
const INTL_MY_STRENGTH = 93;
const INTL_OPP_STRENGTH = { qf: 76, sf: 86, final: 94, bronze: 84 };

const INTL_OPPONENTS = {
  asian_games: {
    qf: ["ph", "th", "cn"], sf: ["cn", "tw", "jp"], final: ["tw", "jp"], bronze: ["cn", "tw", "jp"],
  },
  premier12: {
    qf: ["nl", "au", "cu"], sf: ["mx", "ve", "tw"], final: ["jp", "us", "tw"], bronze: ["mx", "us", "ve"],
  },
  wbc: {
    qf: ["nl", "cu", "it"], sf: ["mx", "pr", "ve"], final: ["jp", "us", "do"], bronze: ["cu", "pr", "ve"],
  },
  olympics: {
    qf: ["mx", "cu", "do"], sf: ["tw", "do", "us"], final: ["jp", "us", "cu"], bronze: ["mx", "cu", "do", "tw"],
  },
  youth_worldcup: {
    qf: ["au", "nl", "mx"], sf: ["cu", "tw", "pr"], final: ["jp", "us", "tw"], bronze: ["mx", "cu", "pr"],
  },
};

function pickIntlOpponent(player, tournamentKey, round, completedRounds) {
  const pools = INTL_OPPONENTS[tournamentKey] ?? INTL_OPPONENTS[player.stage === "high" ? "youth_worldcup" : "wbc"];
  const eligible = pools[round].filter(id => !completedRounds.some(r => r.opponentId === id));
  // 시즌마다 상대를 바꾸되, 같은 브래킷을 다시 열어도 선택은 유지한다.
  const year = state.gameDate?.year ?? player.age ?? 0;
  return eligible[year % eligible.length];
}

function simulateIntlRound(player, round, opponentId) {
  const baseStage = ["mlb", "npb", "high", "univ"].includes(player.stage) ? player.stage : "pro1";
  const ageRange = baseStage === "high" ? [16, 18]
                 : baseStage === "univ" ? [19, 22]
                 : baseStage === "mlb" ? [22, 38]
                 : [22, 36];
  const mk = (id, name, strength, isPlayer) => ({
    id, name, strength,
    roster: createRoster(strength, ageRange, { stage: baseStage }),
    record: { w: 0, l: 0, t: 0 },
    isPlayerTeam: isPlayer,
  });
  const myNational  = mk(-400, t("seasonEvent.intlMyTeamName"), INTL_MY_STRENGTH, true);
  const oppNational = mk(-401, t("seasonEvent.intlNation." + opponentId), INTL_OPP_STRENGTH[round], false);
  const tempLeague = {
    stage: baseStage === "mlb" ? "mlb_final" : "pro1_final",
    teams: [myNational, oppNational],
    schedule: [], weeksPerSeason: 1, gamesPerWeek: 1,
  };
  return simulateGame(tempLeague, { home: myNational.id, away: oppNational.id }, player);
}

function summarizeIntlGame(r) {
  const myEntry  = r.home.team.isPlayerTeam ? r.home : r.away;
  const oppEntry = myEntry === r.home ? r.away : r.home;
  const won = myEntry.score === oppEntry.score ? r.winner === myEntry.team.name : myEntry.score > oppEntry.score;
  return { my: myEntry.score, opp: oppEntry.score, won };
}

// 기존 시즌 중 라이브 경기 기록은 구버전 저장의 8강 결과로 소비한다.
export function recordIntlLiveGame(player, r) {
  if (!player || !r?.home?.team || !r?.away?.team) return null;
  const live = { ...summarizeIntlGame(r), age: player.age };
  player.pendingTournamentGame = live;
  return live;
}

export function simulateIntlFinal(player, { tournamentKey = player.pendingTournament?.key, bracket, savedGame } = {}) {
  const opponentId = bracket?.finalOpponent
    ?? pickIntlOpponent(player, tournamentKey, "final", bracket?.rounds ?? []);
  if (bracket) bracket.finalOpponent = opponentId;
  if (savedGame) {
    // 구버전 결과와 언어를 바꾼 저장에서도 경기 데이터는 유지하고 상대 이름만 갱신한다.
    const mine = savedGame.home.team.isPlayerTeam ? savedGame.home.team : savedGame.away.team;
    const opponent = mine === savedGame.home.team ? savedGame.away.team : savedGame.home.team;
    const name = t("seasonEvent.intlNation." + opponentId);
    const myName = t("seasonEvent.intlMyTeamName");
    if (savedGame.winner === opponent.name) savedGame.winner = name;
    else if (savedGame.winner === mine.name) savedGame.winner = myName;
    opponent.name = name;
    mine.name = myName;
    return savedGame;
  }
  let result;
  do {
    result = simulateIntlRound(player, "final", opponentId);
  } while (result && result.home.score === result.away.score);
  return result;
}

export function finishIntlBracket(partial, finalGame) {
  const final = finalGame ? summarizeIntlGame(finalGame) : null;
  return {
    placement: final?.won ? "gold" : "silver",
    rounds: final ? [...partial.rounds, { round: "final", opponentId: partial.finalOpponent, ...final }] : partial.rounds,
    outcomeKind: final?.won ? "great" : "ok",
  };
}

export function simulateIntlBracket(player, { tournamentKey = player.pendingTournament?.key, stopBeforeFinal = false } = {}) {
  if (!state.league || !getPlayerTeam(state.league)) return null;

  const rounds = [];
  // 라이브 경기를 이미 치렀다면 그 결과를 본인의 첫 경기(8강)로 사용 (1회 소비).
  let liveGame = player.pendingTournamentGame ?? null;
  delete player.pendingTournamentGame;
  // 다른 시즌에 저장된 라이브 결과는 재사용하지 않는다 (브래킷 미실행 후 잔존 방지).
  if (liveGame && liveGame.age != null && liveGame.age !== player.age) liveGame = null;
  const play = (roundKey) => {
    const opponentId = pickIntlOpponent(player, tournamentKey, roundKey, rounds);
    if (liveGame && roundKey === "qf") {
      const g = { my: liveGame.my, opp: liveGame.opp, won: Boolean(liveGame.won) };
      // 구버전 라이브 결과에는 상대국이 없으므로 나중에 고른 국가를 붙이지 않는다.
      rounds.push({ round: roundKey, opponentId: liveGame.opponentId ?? null, ...g });
      liveGame = null;
      return g;
    }
    const result = simulateIntlRound(player, roundKey, opponentId);
    const g = result ? summarizeIntlGame(result) : null;
    if (g) rounds.push({ round: roundKey, opponentId, ...g });
    return g;
  };

  let placement = "none";
  let g = play("qf");
  if (!g) return null;                       // 첫 경기 시뮬 실패 → 폴백(호출측이 난수 처리)
  if (g.won) {
    g = play("sf");
    if (g && g.won) {
      const finalOpponent = pickIntlOpponent(player, tournamentKey, "final", rounds);
      const partial = { awaitingFinal: true, rounds, finalOpponent };
      return stopBeforeFinal ? partial : finishIntlBracket(partial, simulateIntlRound(player, "final", finalOpponent));
    } else if (g) {
      g = play("bronze");
      placement = g && g.won ? "bronze" : "none";   // 동메달전 패 = 4위
    }
  }
  const outcomeKind = placement === "bronze" ? "ok" : "bad";
  return { placement, rounds, outcomeKind };
}

// 발표 화면과 시뮬레이션에서 같은 올스타 로스터 사용.
export function createAllStarMatchup(player, league) {
  const baseStage = player.stage === "mlb" ? "mlb" : player.stage === "npb" ? "npb" : "pro1";
  const ageRange = baseStage === "mlb" ? [22, 38] : [22, 36];
  const myTeam = getPlayerTeam(league);
  if (!myTeam) return null;

  const allStarStrength = 90;  // 올스타급 — 일반 팀(70) 대비 매우 강함
  const myAllStars = {
    id: -300,
    name: baseStage === "mlb" ? "League All-Stars" : t("seasonEvent.allStarMyTeamName"),
    strength: allStarStrength,
    roster: [
      // 본인 + NPC 올스타 채우기. 본인이 라인업/마운드에 들어가는 건 simulator 가 처리.
      ...createRoster(allStarStrength, ageRange, { stage: baseStage }),
    ],
    record: { w: 0, l: 0, t: 0 },
    isPlayerTeam: true,
  };
  const oppAllStars = {
    id: -301,
    name: baseStage === "mlb" ? "Opposing All-Stars" : t("seasonEvent.allStarOppTeamName"),
    strength: allStarStrength,
    roster: createRoster(allStarStrength, ageRange, { stage: baseStage }),
    record: { w: 0, l: 0, t: 0 },
    isPlayerTeam: false,
  };

  return {
    stage: baseStage === "mlb" ? "mlb_final" : baseStage === "npb" ? "npb_final" : "pro1_final",
    teams: [myAllStars, oppAllStars],
    schedule: [],
    weeksPerSeason: 1,
    gamesPerWeek: 1,
  };
}

export function simulateAllStarGame(player, league, { matchup = createAllStarMatchup(player, league), forcedRoles } = {}) {
  if (!matchup) return null;
  const [home, away] = matchup.teams;
  return simulateGame(matchup, { home: home.id, away: away.id }, player, { forcedRoles });
}

const MEDIA_EN_TEMPLATES = {
  hs_monster: [
    "[High School Baseball] {playerName} stands out for {clubName} with {statValue}.",
    "[Prep Box Score] {clubName}'s {playerName} posts {statValue}.",
    "[Prep Game Notes] {statValue} today for {playerName} of {clubName}.",
  ],
  university_performance: [
    "[College Baseball] {playerName} records {statValue} for {clubName}.",
    "[College Game Notes] {clubName}'s {playerName} stands out with {statValue}.",
    "[College Box Score] {statValue} today for {playerName} of {clubName}.",
  ],
  draft_developmental: [
    "[Futures League] {clubName}'s {playerName} posts {statValue}.",
    "[Futures Game Notes] {playerName} stands out for {clubName} with {statValue}.",
    "[Futures Box Score] {statValue} today for {playerName} of {clubName}.",
  ],
  win_streak_drought_end: [
    "[KBO] {playerName} records {statValue} for {clubName}.",
    "[KBO Game Notes] {clubName}'s {playerName} stands out with {statValue}.",
    "[KBO Box Score] {statValue} today for {playerName} of {clubName}.",
  ],
  military_sangmu_exempt: [
    "[Sangmu Report] {playerName} posts {statValue} for {clubName}.",
    "[Sangmu Game Notes] {clubName}'s {playerName} records {statValue} in Futures action.",
    "[Sangmu Box Score] {statValue} today for {playerName} of {clubName}.",
  ],
  npb_performance: [
    "[Japan Baseball] {clubName}'s {playerName} records {statValue}.",
    "[Japan Game Notes] {playerName} stands out for {clubName} with {statValue}.",
    "[Japan Box Score] {statValue} today for {playerName} of {clubName}.",
  ],
  mlb_posting_callup: [
    "[U.S. Baseball] {playerName} posts {statValue} for {clubName}.",
    "[U.S. Game Notes] {clubName}'s {playerName} stands out with {statValue}.",
    "[U.S. Box Score] {statValue} today for {playerName} of {clubName}.",
  ],
  milestone: [
    "[Game Notes] {playerName} records {statValue} for {clubName}.",
    "[Box Score] {statValue} today for {playerName} of {clubName}.",
    "[Game Report] {clubName}'s {playerName} posts {statValue}.",
  ],
};

const DILEMMA_SEASON_REQUIREMENTS = {
  ev_pro1_09_captain_armband_burden: { minAge: 25, minProSeasons: 4 },
  ev_pro1_16_veteran_mentor_rookie_slump: { minAge: 24, minProSeasons: 3 },
};

const PRO_HISTORY_STAGES = new Set(["pro1", "pro2", "sangmu", "npb", "npb2", "mlb", "mlb_aaa", "mlb_aa", "mlb_a"]);

export function countProSeasons(player) {
  if (!player) return 0;
  const histCount = Array.isArray(player.careerHistory)
    ? player.careerHistory.filter((h) => h && PRO_HISTORY_STAGES.has(h.stage)).length
    : 0;
  const kboQual = Number(player.kboQualifiedSeasons ?? 0);
  return Math.max(histCount, kboQual);
}

function matchMilitaryRequirement(player, req) {
  if (!req) return true;
  const done = Boolean(player?.militaryDone);
  const exempt = Boolean(player?.militaryExempt) || player?.militaryState === "EXEMPT";
  const discharged = player?.militaryState === "DISCHARGED" || (done && !exempt && player?.stage !== "sangmu");
  if (req === "unserved") return !done && !exempt && player?.stage !== "sangmu";
  if (req === "exempt") return exempt;
  if (req === "discharged") return discharged;
  return false;
}

function matchDilemmaRole(player, reqRole) {
  if (!reqRole || !player) return true;
  const isTwoWay = player.talent === "two_way" || player.archetype === "two_way"
    || (player.batter && player.pitcher && player.position === "TWO_WAY");
  if (isTwoWay) return true;
  const isPitcher = player.position === "SP" || player.position === "RP" || player.position === "P"
    || player.talent === "pitcher" || player.archetype === "fireballer" || player.archetype === "finesse_pit";
  return reqRole === "pitcher" ? isPitcher : !isPitcher;
}

export function pickDilemmaEvent(player, stageScope = null, rng = Math.random) {
  const db = getMasterDb();
  const dilemmas = db?.events?.dilemmas ?? [];
  if (dilemmas.length === 0) return null;

  const targetStage = stageScope || player?.stage || "high";
  const age = Number(player?.age ?? 18);
  const proSeasons = countProSeasons(player);

  const checkPlausibility = (ev, strictAge = true) => {
    if (ev.regularSeasonExclude) return false;
    if (ev.requiresDevelopmental && !player?.isDevelopmental) return false;
    if (!matchMilitaryRequirement(player, ev.militaryRequired)) return false;
    if (!matchDilemmaRole(player, ev.role)) return false;
    if (ev.minGrade != null && !(Number(player?.grade) >= ev.minGrade)) return false;
    const override = DILEMMA_SEASON_REQUIREMENTS[ev.id] ?? {};
    const minProSeasons = override.minProSeasons ?? ev.minProSeasons ?? 0;
    if (proSeasons < minProSeasons) return false;
    if (strictAge) {
      const minAge = override.minAge ?? ev.minAge;
      if ((minAge != null && age < minAge) || (ev.maxAge != null && age > ev.maxAge)) return false;
    }
    return true;
  };

  let pool = dilemmas.filter((ev) => {
    const scope = Array.isArray(ev.stageScope) ? ev.stageScope : [];
    const stageOk = scope.length === 0 || scope.includes(targetStage)
      || (targetStage.startsWith("mlb_") && scope.includes("mlb"))
      || ((targetStage === "npb" || targetStage === "npb2") && scope.includes("pro1"));
    return stageOk && checkPlausibility(ev, true);
  });

  if (pool.length === 0) {
    pool = dilemmas.filter((ev) => {
      const scope = Array.isArray(ev.stageScope) ? ev.stageScope : [];
      const stageOk = scope.length === 0 || scope.includes(targetStage)
        || ((targetStage === "npb" || targetStage === "npb2") && scope.includes("pro1"));
      return stageOk && checkPlausibility(ev, false);
    });
  }
  if (pool.length === 0) return null;

  // Repeat avoidance: prefer dilemmas not in player.seenDilemmaIds (capped to last 40).
  // The id is recorded HERE (pickDilemmaEvent is the single entry point that selects an event;
  // applyDilemmaOutcome only resolves a choice). The player object is persisted whole, so no state.js change is needed.
  const seen = Array.isArray(player?.seenDilemmaIds) ? player.seenDilemmaIds : [];
  const unseen = pool.filter((ev) => !seen.includes(ev.id));
  if (unseen.length >= 1) pool = unseen;

  // Weighted random pick by triggerWeight (default 1).
  const weightOf = (ev) => {
    const w = Number(ev.triggerWeight ?? 1);
    return Number.isFinite(w) && w > 0 ? w : 1;
  };
  const totalWeight = pool.reduce((s, ev) => s + weightOf(ev), 0);
  let roll = rng() * totalWeight;
  let chosen = pool[pool.length - 1];
  for (const ev of pool) {
    roll -= weightOf(ev);
    if (roll < 0) { chosen = ev; break; }
  }

  if (player && typeof player === "object") {
    player.seenDilemmaIds = [...seen.filter((id) => id !== chosen.id), chosen.id].slice(-40);
  }

  const picked = structuredClone(chosen);
  const replaceAgeText = (obj) => {
    if (!obj || typeof obj !== "object") return;
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === "string") {
        obj[k] = v
          .replace(/만\s*26세/g, `만 ${age}세`)
          .replace(/\b26-year-old\b/gi, `${age}-year-old`)
          .replace(/\{(?:age|playerAge)\}/g, String(age));
      } else if (Array.isArray(v)) {
        for (const item of v) replaceAgeText(item);
      } else if (v && typeof v === "object") {
        replaceAgeText(v);
      }
    }
  };
  replaceAgeText(picked);
  return picked;
}

function applySingleStatDelta(player, statKey, delta) {
  if (!player || !statKey || typeof delta !== "number" || !Number.isFinite(delta)) return 0;
  let group = null;
  if (BATTER_STATS.includes(statKey)) group = "batter";
  else if (PITCHER_STATS.includes(statKey)) group = "pitcher";
  else return 0;

  if (player[group]?.[statKey] == null) return 0;
  const cap = getPlayerStatCap(player, statKey);
  const before = Number(player[group][statKey]);
  const after = Math.max(STAT_MIN, Math.min(cap, before + delta));
  player[group][statKey] = +after.toFixed(1);
  return +(after - before).toFixed(1);
}

export function applyDilemmaOutcome(player, eventObj, choiceIdx = 0, rng = Math.random) {
  if (!player || !eventObj || !Array.isArray(eventObj.choices) || eventObj.choices.length === 0) {
    return { tier: "ok", statChanges: {}, outcome: null };
  }
  const choice = eventObj.choices[choiceIdx] ?? eventObj.choices[0];
  const outcomes = choice?.outcomes ?? {};
  const pGreat = Number(outcomes.great?.prob ?? 0.25);
  const pOk = Number(outcomes.ok?.prob ?? 0.55);
  const r = rng();
  const tier = r < pGreat ? "great" : r < pGreat + pOk ? "ok" : "bad";
  const picked = outcomes[tier] ?? outcomes.ok ?? outcomes.great ?? outcomes.bad ?? {};

  const statChanges = {};
  if (picked.statDeltas && typeof picked.statDeltas === "object") {
    for (const [k, d] of Object.entries(picked.statDeltas)) {
      const actual = applySingleStatDelta(player, k, Number(d));
      if (actual !== 0) statChanges[k] = actual;
    }
  }

  if (typeof picked.staminaDelta === "number" && picked.staminaDelta !== 0) {
    player.condition = Math.max(20, Math.min(100, Number(player.condition ?? 80) + picked.staminaDelta * 0.4));
  }
  if (typeof picked.fameDelta === "number" && picked.fameDelta !== 0) {
    addFame(player, picked.fameDelta);
  }
  if (typeof picked.moneyDelta === "number" && picked.moneyDelta !== 0) {
    player.money = Math.max(0, Number(player.money ?? 0) + picked.moneyDelta);
  }
  if (typeof picked.teamStrengthDelta === "number" && picked.teamStrengthDelta !== 0 && player.clubId) {
    player.clubStrengthBoosts = player.clubStrengthBoosts ?? {};
    const cur = Number(player.clubStrengthBoosts[player.clubId] ?? 0);
    player.clubStrengthBoosts[player.clubId] = +Math.max(-10, Math.min(20, cur + picked.teamStrengthDelta)).toFixed(2);
  }

  const db = getMasterDb();
  if (picked.traitGainOrCure) {
    const tid = picked.traitGainOrCure;
    const tDef = db?.traits?.byId?.get(tid);
    if (!Array.isArray(player.catalogTraits)) player.catalogTraits = [];
    if (tid.startsWith("cure:")) {
      const targetId = tid.slice(5);
      player.catalogTraits = player.catalogTraits.filter((id) => id !== targetId);
    } else if (tDef && !player.catalogTraits.includes(tid)) {
      player.catalogTraits.push(tid);
    }
  }

  if (typeof picked.injuryRisk === "number" && picked.injuryRisk > 0.45 && rng() < picked.injuryRisk * 0.25) {
    applyInjury(player, 0.5);
  }

  return {
    tier,
    statChanges,
    resultTextKo: picked.resultTextKo || "",
    resultTextEn: picked.resultTextEn || "",
    outcome: picked,
  };
}

function interpolateTemplate(str, ctx = {}) {
  if (!str) return "";
  const vars = {
    playerName: ctx.playerName || "Rookie",
    clubName: ctx.clubName || "Sabers",
    statValue: ctx.statValue || ctx.statLine || "OVR UP",
    statLine: ctx.statLine || ctx.statValue || "OVR UP",
    rivalName: ctx.rivalName || (getLocale() === "ko" ? "상대 라이벌" : "Rival"),
    year: String(ctx.year ?? 2026),
  };
  let out = String(str);
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, v);
  }
  // Catch any leftover bracketed custom placeholders cleanly
  out = out.replace(/\{[a-zA-Z0-9_]+\}/g, vars.statValue);
  return out;
}

export function generateMediaReaction(categoryOrTrigger = "milestone", ctx = {}, locale = null, rng = Math.random) {
  const db = getMasterDb();
  const templates = db?.events?.mediaTemplates ?? [];
  const loc = locale || getLocale() || "en";
  const resolvedClubName = ctx.clubName
    || (ctx.clubId ? (loc === "ko" ? getClubById(ctx.clubId)?.nameKo : getClubById(ctx.clubId)?.nameEn) : null)
    || (loc === "ko" ? "구단" : "Club");
  const fullCtx = { ...ctx, clubName: resolvedClubName };

  const completedRuns = Number(state.regression?.runs ?? 0);
  const allowNemesisMedia = completedRuns >= 1
    && (categoryOrTrigger === "nemesis_rematch_revenge" || String(categoryOrTrigger).startsWith("nemesis_"));
  const safeTemplates = allowNemesisMedia
    ? templates
    : templates.filter((m) => m.category !== "nemesis_rematch_revenge");

  const genericTemplates = safeTemplates.filter(m => !m.eventOnly);
  // Specific storylines require an exact trigger. A category alone only selects game coverage.
  const candidates = [
    safeTemplates.filter(m => m.triggerCondition === categoryOrTrigger),
    genericTemplates.filter(m => m.category === categoryOrTrigger),
    genericTemplates.filter(m => m.category === "milestone"),
    genericTemplates,
  ].find(pool => pool.length > 0) ?? [];
  const tpl = candidates.length > 0 ? candidates[Math.floor(rng() * candidates.length)] : null;

  let headline = "";
  let subhead = "";
  let comments = [];

  if (loc === "ko" && tpl) {
    headline = interpolateTemplate(tpl.headlineKo, fullCtx);
    subhead = interpolateTemplate(tpl.subheadKo, fullCtx);
    comments = (tpl.communityCommentsKo ?? []).slice(0, 2).map((c) => interpolateTemplate(c, fullCtx));
  } else if (loc === "ko") {
    headline = interpolateTemplate("[경기노트] {clubName} {playerName}, 오늘 경기에서 {statValue}", fullCtx);
    subhead = fullCtx.statValue || fullCtx.statLine || "";
  } else {
    const pool = MEDIA_EN_TEMPLATES[tpl?.category] ?? MEDIA_EN_TEMPLATES.milestone;
    const raw = pool[Math.floor(rng() * pool.length)];
    headline = interpolateTemplate(raw, fullCtx);
    subhead = `${fullCtx.clubName} Beat · ${fullCtx.statValue || fullCtx.statLine || "Season Update"}`;
    comments = [
      `${fullCtx.playerName} is keeping ${fullCtx.clubName} fans glued to every pitch!`,
    ];
  }

  const item = {
    id: tpl?.id || `media_${Date.now()}`,
    category: tpl?.category || categoryOrTrigger,
    headline,
    subhead,
    comments,
    year: state.gameDate?.year ?? fullCtx.year ?? 2026,
    week: state.gameDate?.week ?? fullCtx.week ?? 1,
  };

  if (!Array.isArray(state.mediaFeed)) state.mediaFeed = [];
  state.mediaFeed.unshift(item);
  if (state.mediaFeed.length > 20) state.mediaFeed.length = 20;

  return item;
}
