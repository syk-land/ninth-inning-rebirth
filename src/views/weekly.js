// 주간 행동 선택 화면
//
// i18n: 사용자 표시 문자열은 모두 t() 호출. 데이터(team.name, player.name)는 생성 시점
// locale 의 풀에서 뽑힌 식별자라 그대로 표시한다 (locale 토글해도 변경되지 않음).

import { state, saveGame, deleteSave, hasSave, pushToast } from "../state.js";
import {
  BATTER_STATS, PITCHER_STATS, TALENTS, overallScore, nationalTeamRating, getStatLabels, getPlayerStatCap, getPlayerMaxStatCap, applyGameExperience, addFame,
  getEffectiveBatter, getEffectivePitcher,
  canUndoInjuryWithAd, undoInjuryWithAftereffect, MAX_AD_INJURY_UNDO_PER_CAREER,
  calculateOps, formatBaseballRate,
} from "../systems/player.js";
import { showConfirmModal } from "./menu.js";
import { advanceToNextSeason, mergeSeasonStats, mergeLiveGameStatsOnce, resolvePendingClutch } from "../systems/week.js";
import { transitionAfterSeason, transitionToStage, eligibleCareerPaths, kboDraft, determineMLBStartStage, compositeScore, checkFreeAgency, applyFreeAgencyDecision, maybeTradeOffer, applyTradeAccept, checkMLBChallenge, TRADE_CONSENT_FAME, canReplaySeasonWithAd, replaySeasonFromSnapshot, getNextStageGoal } from "../systems/career.js";
import { getPlayerTeam, getTeamById, standings } from "../systems/league.js";
import { createFaceSVG } from "../render/avatars.js";
import { AUTO_PRESETS, autoFillWeek, topWeightStat, isTrainDirectionMaxed, getActiveCoachHintForPreset } from "../systems/autoTrain.js";
import { teamAvgOvr } from "../systems/npc.js";
import { showInterstitialAd, showRewardedAd } from "../systems/ads.js";
import { CATEGORY_KEYS, applyCategoryAndPickEvent, applyEventChoice, getAvailableCategories, getIntlTournamentKey, isTournamentEvent } from "../systems/offseason.js";
import { appearanceChance, batterOVR, pitcherOVR, decideRolesForGame, predictMainBatStart } from "../systems/simulator.js";
import { createRadarSVG } from "../render/radar.js";
import { formatGameDate, t, getLocale } from "../i18n/index.js";
import { createKairoStage, updateKairoStage } from "./kairoStage.js";
import { getActiveTournaments } from "../data/tournaments.js";
import { simulateFinal, applyFinalReward } from "../systems/finals.js";
import { createPOVScene, runInteractiveAtBat, pulseDiamondHome } from "../render/finalAnim.js";
import { sfx, playBgm } from "../assets/audio.js";
import { createImage } from "../assets/images.js";

// 이벤트 컷 삽입 헬퍼 — 에셋 있으면 즉시(eager) 일러스트 로드, 없으면(파일 X) 숨김 처리.
function eventCut(key) {
  // 16:9 가로 픽셀아트 일러스트를 비율 유지 상태로 표시해 크롭 방지.
  return createImage(key, {
    className: "nir-event-cut",
    style: "width:100%; max-width:320px; aspect-ratio:16 / 9; margin:0 auto 10px; border-radius:8px; overflow:hidden; border:2px solid #4a3321;",
    imgStyle: "width:100%; height:100%; object-fit:cover;",
    eager: true,
  });
}
import { randomName } from "../data/names.js";
import { findClubByTeamName, getClubById, getTeamPool, opponentUniformColors } from "../data/teams.js";
import { checkMilitaryTrigger, applyMilitaryService, MILITARY_OPTIONS } from "../systems/military.js";
import { simulatePostseasonGame, applyRoundReward, advanceToNextRound, pushPostseasonRecord, recordSeriesGame, isSeriesClinched, seriesWinner, winsToClinch } from "../systems/postseason.js";
import { nextPendingEvent, clearPendingEvent, createAllStarMatchup, simulateAllStarGame, applyAllStarReward, applyIntlTournamentReward, simulateIntlBracket, simulateIntlFinal, finishIntlBracket, applyDilemmaOutcome } from "../systems/seasonEvents.js";
import { computeHallOfFameScore, hofRank, inductClubRetiredNumber, applyLegacyMentorEvent } from "../systems/hallOfFame.js";
import { evaluateAnnualSalary, resolveSalaryNegotiation, isMlbCurrencyStage, purchaseCareerShopItem, getEquippedShopBonuses, formatKoreanMoney } from "../systems/economy.js";
import {
  formatDualOfferValue,
  checkOverseasWindowEligibility,
  checkKboReturnFaEligibility,
  createOverseasWindowSession,
  stepOverseasWindowDay,
  acceptOverseasOffer,
} from "../systems/overseasWindow.js";
import { showOverseasAndReturnModal } from "./overseasModal.js";
import { offerPreFaMultiYearExtension, acceptPreFaMultiYearExtension, checkBiennialSecondaryDraft } from "../systems/faAndPosting.js";
import { recordRun, loadRegressionMeta, saveRegressionMeta, addBalance, unlockItem, hasScoredCareer, getRemainingDailyAdDoubles, hasDoubledCareerRp, claimCareerAdDoubleBonus, MAX_DAILY_AD_RP_DOUBLE } from "../systems/regression.js";
import { archiveRetiredLegendCard } from "../systems/dreamTeam.js";
import { generateChallengeProofCode, renderRetirementShareCard, exportOrShareCareerCard } from "../systems/shareAndChallenge.js";
import { getCardTierSpec } from "../render/playerCard.js";
import { saveToCloud, getCloudSaveMeta } from "../cloud/cloudSave.js";
import { isSignedIn, isAnonymousUser } from "../cloud/auth.js";
import { saveSettings, getSetting, setSetting } from "../systems/settings.js";
import { getMasterDb, localizedField } from "../data/dataLoader.js";
import { renderPlayerCardElement } from "../render/playerCard.js";
import { countPendingNemeses, findRivalById } from "../systems/rivals.js";
import { describeClutchOption, resolveClutchDecision } from "../systems/clutchAtBat.js";
import { getIconAsset, getClubEmblemAsset, hasClubEmblemAsset } from "../assets/manifest.js";
import { createNamedPlayerPortrait, createNpcPortrait } from "../render/pixelPortrait.js";
import { PAID_TRAININGS, getPaidTrainingCost, executePaidTraining, evaluateMetaAchievements } from "../systems/achievements.js";
import { peekGearAcquired, drainGearAcquired } from "../systems/gearAcquired.js";

export function renderWeekly(root, route, opts = {}) {
  renderWeeklyView(root, route, opts);
  if (state.view === "weekly") watchGearAcquired(route);
}

function renderWeeklyView(root, route, opts) {
  const { player, league, season } = state;
  if (!player || !league || !season) {
    route("menu"); return;
  }
  if (season.finished) {
    // 결승 모달이 살아있으면 시즌 종료 화면 진입 미룸 — 사용자에게 *시즌 종료 후 결승* 으로
    // 보이는 위화감 제거. 결승 처리 끝나면 다음 route("weekly") 호출 시 이 분기 통과해서
    // renderSeasonEnd 진입.
    if (state.pendingFinal) {
      showFinalModalIfNeeded(route);
      drainPendingToasts();
      return;
    }
    // PO 진행 중이면 — "정규시즌 종료" 화면 대신 "포스트시즌 진행 중" 안내.
    // PO 도 시즌의 일부 — PO 끝나야 진짜 시즌 종합 화면 진입.
    if (state.pendingPostseason) {
      renderPostseasonStandby(root, route);
      showPostseasonModalIfNeeded(route);
      drainPendingToasts();
      return;
    }
    renderSeasonEnd(root, route);
    // pendingToasts 큐 처리 — 시즌 종료 시점에 쌓인 토스트(수상/탈락 등)를
    // 여기서 비워야 다음 시즌 첫 렌더로 밀리지 않는다.
    drainPendingToasts();
    showSeasonEventModalIfNeeded(route);
    if (state.offseason?.selectedCategory === "intl_tournament" && !nextPendingEvent()) {
      showOffseasonModal(route);
    }
    showGearRebuyModalIfNeeded(route);
    return;
  }

  // 훈련 방향의 최고비중 스탯이 cap 도달 → 일시정지 + 방향 변경 안내(자동모드, 방향당 1회).
  if (state.autoMode && !state.paused && !state.trainSwitchAcked
      && isTrainDirectionMaxed(player, state.autoMode)) {
    state.paused = true;
    state.trainSwitchAcked = true;
    openTrainSwitchModal(route);
  }

  // tick 자동 호출 시 기존 대시보드 골격(모바일 탭바 + 5탭 도크 + 경기장 + 일정)을 그대로 유지하고
  // 데이터 영역만 in-place 갱신한다 — 4배속(125ms)에서도 탭/훈련 버튼 클릭이 DOM 재생성으로 유실되지 않도록.
  const isKo = getLocale() === "ko";
  const club = getClubById(player.clubId);
  const meta = state.regression ?? loadRegressionMeta();
  const nemesisCount = countPendingNemeses(meta);

  if (opts.fromTick) {
    const existingGrid = root.querySelector("[data-keep='weekly-dashboard']");
    if (existingGrid) {
      const kairo = existingGrid.querySelector("[data-keep='kairo-stage']");
      if (kairo) updateKairoStage(kairo, player, league, season, state.tickSpeed ?? 500);

      const sched = existingGrid.querySelector("[data-keep='schedule']");
      if (sched) updateSchedulePanel(sched);

      const colLeft = existingGrid.querySelector("#dash-col-left");
      if (colLeft) {
        const nextLeftSig = computeLeftColSig(player, club, nemesisCount, isKo);
        if (colLeft.dataset.sig !== nextLeftSig) {
          colLeft.dataset.sig = nextLeftSig;
          colLeft.innerHTML = "";
          colLeft.appendChild(renderWeeklyPlayerCard(player, club, nemesisCount));
          colLeft.appendChild(renderHeaderInfo(player, league, season));
          colLeft.appendChild(renderTraitsPanel(player, isKo));
        }
      }

      const centerBottom = existingGrid.querySelector(".center-bottom-strip");
      if (centerBottom) {
        const nextCenterSig = computeCenterBottomSig(state.lastPitchTelemetry, state.mediaFeed, isKo);
        if (centerBottom.dataset.sig !== nextCenterSig) {
          renderCenterBottomStrip(centerBottom, isKo, nextCenterSig);
        }
      }

      const mobileQuick = existingGrid.querySelector("[data-keep='mobile-quick-status']");
      if (mobileQuick) updateMobileQuickStatus(mobileQuick, season, isKo);

      const carousel = existingGrid.querySelector("[data-keep='weekly-carousel']");
      if (carousel && typeof carousel._refreshFromTick === "function") {
        carousel._refreshFromTick(player, league, season);
      }

      showInjuryToastIfNeeded(route);
      drainPendingToasts();
      if (state.pendingClutch?.game) {
        showClutchModalIfNeeded(route);
        return;
      }
      showFinalModalIfNeeded(route);
      showSeasonEventModalIfNeeded(route);
      showClutchModalIfNeeded(route);
      showDilemmaModalIfNeeded(route);
      showMentorModalIfNeeded(route);
      showGearRebuyModalIfNeeded(route);
      return;
    }
  }

  root.innerHTML = "";

  const tabBar = document.createElement("div");
  tabBar.className = "mobile-tablist";
  tabBar.setAttribute("role", "tablist");
  tabBar.setAttribute("aria-label", isKo ? "대시보드 패널" : "Dashboard Panels");

  const colLeft = document.createElement("div");
  colLeft.className = "dash-col dash-col-left";
  colLeft.id = "dash-col-left";
  colLeft.setAttribute("role", "tabpanel");
  colLeft.setAttribute("aria-labelledby", "tab-btn-left");

  const colCenter = document.createElement("div");
  colCenter.className = "dash-col dash-col-center";
  colCenter.id = "dash-col-center";
  colCenter.setAttribute("role", "tabpanel");
  colCenter.setAttribute("aria-labelledby", "tab-btn-center");

  const colRight = document.createElement("div");
  colRight.className = "dash-col dash-col-right";
  colRight.id = "dash-col-right";
  colRight.setAttribute("role", "tabpanel");
  colRight.setAttribute("aria-labelledby", "tab-btn-right");

  const tabDefs = [
    { key: "left", label: isKo ? "선수 카드" : "Card", panel: colLeft },
    { key: "center", label: isKo ? "경기장" : "Stadium", panel: colCenter },
    { key: "right", label: isKo ? "일정 / 상점" : "Clubhouse", panel: colRight },
  ];

  function syncMobileTabs() {
    for (const def of tabDefs) {
      const btn = tabBar.querySelector(`[data-tab='${def.key}']`);
      const active = activeMobileTab === def.key;
      if (btn) btn.setAttribute("aria-selected", String(active));
      def.panel.hidden = !active;
    }
  }

  for (const def of tabDefs) {
    const b = document.createElement("button");
    b.type = "button";
    b.id = `tab-btn-${def.key}`;
    b.setAttribute("role", "tab");
    b.dataset.tab = def.key;
    b.textContent = def.label;
    b.addEventListener("click", () => {
      activeMobileTab = def.key;
      syncMobileTabs();
    });
    tabBar.appendChild(b);
  }
  syncMobileTabs();

  // Left Column: 6-tier live card + compact core vitals + collapsible traits
  colLeft.dataset.sig = computeLeftColSig(player, club, nemesisCount, isKo);
  colLeft.appendChild(renderWeeklyPlayerCard(player, club, nemesisCount));
  colLeft.appendChild(renderHeaderInfo(player, league, season));
  colLeft.appendChild(renderTraitsPanel(player, isKo));

  // Center Column: Wide 512x256 Kairo stadium + collapsible 1-line ABS & Media summary strip
  const stageEl = createKairoStage(player, league, season);
  stageEl.dataset.tutorialTarget = "stadium-and-shop";
  colCenter.appendChild(stageEl);
  const centerBottom = document.createElement("div");
  centerBottom.className = "center-bottom-strip";
  renderCenterBottomStrip(centerBottom, isKo, computeCenterBottomSig(state.lastPitchTelemetry, state.mediaFeed, isKo));
  colCenter.appendChild(centerBottom);

  const mobileQuick = renderMobileQuickStatus(season, isKo, () => {
    activeMobileTab = "right";
    syncMobileTabs();
  });
  colCenter.appendChild(mobileQuick);

  // Right Column: Schedule (+ Career Shop / Sangmu inline quick bar) + 1-Click Command Dock
  colRight.appendChild(renderSchedulePanel(route));
  colRight.appendChild(renderWeeklyCarousel(route, player, league, season));

  const grid = document.createElement("div");
  grid.className = "dashboard-grid";
  grid.dataset.keep = "weekly-dashboard";
  grid.appendChild(colLeft);
  grid.appendChild(colCenter);
  grid.appendChild(colRight);

  root.appendChild(tabBar);
  root.appendChild(grid);

  // 새 부상 발생 시 토스트 (한 번만)
  showInjuryToastIfNeeded(route);

  // pendingToasts 큐 처리 (탈락 알림 등)
  drainPendingToasts();

  if (state.pendingClutch?.game) {
    showClutchModalIfNeeded(route);
    return;
  }
  // 토너먼트 결승 진출 — 모달 발동 (한 번만)
  showFinalModalIfNeeded(route);
  // 시즌 중 이벤트 모달 (올스타전 등) — pendingEvents 큐 첫 항목
  showSeasonEventModalIfNeeded(route);
  // 9회말 클러치 4택 / 직접 승부 개입 모달
  showClutchModalIfNeeded(route);
  // 시즌 중 딜레마 (60종) 및 2회차+ 전생 멘토 (20종) 모달
  showDilemmaModalIfNeeded(route);
  showMentorModalIfNeeded(route);
  showGearRebuyModalIfNeeded(route);
}

let activeMobileTab = "center";
let centerDrawerOpen = false;
let traitsExpanded = false;
let activePresetCat = null; // "bat" | "pit" | "mix" | null (auto-follow active preset)

const PRESET_CATEGORIES = [
  { key: "bat", labelKo: "타격", labelEn: "Batting", presets: ["slugger", "contact", "speedster", "defender", "batter_balance"] },
  { key: "pit", labelKo: "투구", labelEn: "Pitching", presets: ["fireballer", "finesse", "pitcher_balance"] },
  { key: "mix", labelKo: "종합·회복", labelEn: "Two-Way / Rest", presets: ["two_way", "recovery"] },
];

function inferPresetCategory(mode, talent) {
  if (mode) {
    const found = PRESET_CATEGORIES.find((c) => c.presets.includes(mode));
    if (found) return found.key;
  }
  if (talent === "pitcher") return "pit";
  if (talent === "batter") return "bat";
  return "mix";
}

function renderMobileQuickStatus(season, isKo, onOpenClubhouse) {
  const bar = document.createElement("div");
  bar.className = "mobile-quick-status";
  bar.dataset.keep = "mobile-quick-status";

  const info = document.createElement("div");
  info.className = "mobile-quick-info";
  info.dataset.mq = "info";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "mobile-quick-btn";
  btn.textContent = isKo ? "훈련·일정 →" : "Train / Plan →";
  btn.addEventListener("click", onOpenClubhouse);

  bar.append(info, btn);
  updateMobileQuickStatus(bar, season, isKo);
  return bar;
}

function updateMobileQuickStatus(bar, season, isKo) {
  const info = bar.querySelector("[data-mq='info']");
  if (!info || !season) return;
  const wk = (season.weekIndex ?? 0) + 1;
  const day = Math.min(5, season.dayIndex ?? 0);
  const modeLabel = state.autoMode ? t("preset." + state.autoMode + ".label") : (isKo ? "수동" : "Manual");
  info.innerHTML = `<span class="mq-week">${isKo ? `${wk}주차 (${day}/5일)` : `W${wk} (D${day}/5)`}</span><span class="mq-mode">${isKo ? "훈련" : "Focus"}: <strong>${modeLabel}</strong></span>`;
}

function renderWeeklyPlayerCard(player, club, nemesisCount) {
  const card = renderPlayerCardElement({ player, club, nemesisCount, locale: getLocale() });
  const subtitle = card.querySelector(".nir-card-sub");
  subtitle.title = subtitle.textContent;
  const clubName = subtitle.firstElementChild;
  clubName.textContent = clubName.textContent.replace(/고등학교(?= · )/, "고");
  return card;
}

function computeLeftColSig(player, club, nemesisCount, isKo) {
  const traitsKey = [...(player.catalogTraits ?? []), ...(player.traits ?? [])].join(",");
  const injKey = player.injury ? `${player.injury.severity}:${player.injury.weeksLeft}` : "0";
  // 정수 OVR 기준으로 비교해 4x 고속 진행 중 평일 소수점 미세 변동마다 좌측 카드가 재조립되지 않게 억제
  return [
    player.name,
    player.age,
    player.grade,
    player.stage,
    club?.id ?? player.teamName ?? "",
    Math.round(batterOVR(player)),
    Math.round(pitcherOVR(player)),
    injKey,
    nemesisCount,
    traitsKey,
    traitsExpanded ? "1" : "0",
    isKo ? "ko" : "en",
  ].join("|");
}

function computeCenterBottomSig(telemetry, feed, isKo) {
  const telKey = telemetry
    ? `${telemetry.isStrike ? 1 : 0}:${telemetry.isBorderlineClip ? 1 : 0}:${telemetry.pitchClockSec ?? 18}:${Math.round((telemetry.xNorm ?? 0) * 10)}:${Math.round((telemetry.zNorm ?? 0) * 10)}`
    : "none";
  const topHeadline = Array.isArray(feed) && feed.length > 0 ? `${feed.length}:${feed[0]?.headline ?? ""}` : "empty";
  return `${centerDrawerOpen ? "open" : "closed"}|${telKey}|${topHeadline}|${isKo ? "ko" : "en"}`;
}

function renderCenterBottomStrip(container, isKo, sig) {
  container.dataset.sig = sig;
  container.innerHTML = "";
  container.classList.toggle("is-collapsed", !centerDrawerOpen);

  const telemetry = state.lastPitchTelemetry;
  const feed = state.mediaFeed;
  const absShort = !telemetry
    ? (isKo ? "ABS 대기" : "ABS Ready")
    : telemetry.isStrike
      ? (telemetry.isBorderlineClip ? (isKo ? "ABS 보더라인 S" : "ABS Borderline S") : (isKo ? "ABS 스트라이크" : "ABS Strike"))
      : (isKo ? "ABS 볼" : "ABS Ball");
  const latestHeadline = Array.isArray(feed) && feed.length > 0
    ? (feed[0]?.headline || "")
    : (isKo ? "첫 공식 경기 후 구단 뉴스가 올라옵니다." : "Clubhouse news appears after game days.");

  const summaryBar = document.createElement("button");
  summaryBar.type = "button";
  summaryBar.className = "center-summary-bar";
  summaryBar.setAttribute("aria-expanded", String(centerDrawerOpen));

  const absBadge = document.createElement("span");
  absBadge.className = `center-summary-badge ${telemetry ? (telemetry.isStrike ? "is-strike" : "is-ball") : ""}`;
  absBadge.textContent = absShort;

  const headlineEl = document.createElement("span");
  headlineEl.className = "center-summary-headline";
  headlineEl.textContent = latestHeadline;
  headlineEl.title = latestHeadline;

  const toggleEl = document.createElement("span");
  toggleEl.className = "center-summary-toggle";
  toggleEl.textContent = centerDrawerOpen
    ? (isKo ? "▲ 접기" : "▲ Hide")
    : (isKo ? "▼ 상세" : "▼ More");

  summaryBar.append(absBadge, headlineEl, toggleEl);
  summaryBar.addEventListener("click", () => {
    centerDrawerOpen = !centerDrawerOpen;
    renderCenterBottomStrip(container, isKo, computeCenterBottomSig(state.lastPitchTelemetry, state.mediaFeed, isKo));
  });
  container.appendChild(summaryBar);

  if (centerDrawerOpen) {
    const detailWrap = document.createElement("div");
    detailWrap.className = "center-bottom-details";
    detailWrap.appendChild(renderAbsHudPanel(telemetry, isKo));
    detailWrap.appendChild(renderMediaTickerPanel(feed, isKo));
    container.appendChild(detailWrap);
  }
}

const REGRESSION_TRAIT_FALLBACK = {
  learner: { ko: "학습자", en: "Fast Learner" },
  ironArm: { ko: "철완", en: "Iron Arm" },
  lateBloomer: { ko: "대기만성", en: "Late Bloomer" },
  extendedPrime: { ko: "전성기 연장", en: "Extended Prime" },
  heirOfLegend: { ko: "전설의 후계자", en: "Heir of Legend" },
  clutchGene: { ko: "강심장", en: "Clutch Gene" },
  scoutFavorite: { ko: "스카우트의 총아", en: "Scout's Favorite" },
};

function resolveRegressionTraitLabel(id, isKo) {
  const i18nKey = `trait.${id}.name`;
  const translated = t(i18nKey);
  if (translated && translated !== i18nKey) return translated;
  const fb = REGRESSION_TRAIT_FALLBACK[id];
  if (fb) return isKo ? fb.ko : fb.en;
  return id;
}

function resolveTalentLabel(talentKey, isKo) {
  if (!talentKey) return "";
  for (const prefix of ["talent.", "menu.talent.", "player.talent."]) {
    const k = prefix + talentKey;
    const val = t(k);
    if (val && val !== k) return String(val).split("—")[0].split("-")[0].trim();
  }
  const mapKo = {
    all_round: "만능형", balanced: "만능형", contact: "교타형", power: "파워형",
    speed: "준족형", defense: "수비형", pitcher: "투수형", fireballer: "강속구형",
    control: "제구형", two_way: "이도류",
  };
  return isKo ? (mapKo[talentKey] || talentKey) : talentKey;
}

let weeklyDomObserverInstalled = false;
function normalizeWeeklyModalAndSummaryDom() {
  if (typeof document === "undefined" || !document.body) return;
  const scopes = [
    ...document.querySelectorAll(".modal-backdrop > .modal-dialog"),
    ...document.querySelectorAll("#view-root .panel"),
  ];
  for (const backdrop of document.querySelectorAll(".modal-backdrop")) {
    const dialog = backdrop.querySelector(":scope > .modal-dialog");
    if (!dialog) continue;
    if (!dialog.style.position) dialog.style.position = "relative";
    const close = backdrop.querySelector(":scope > .modal-close")
      ?? dialog.querySelector(":scope > .modal-close");
    const liveControls = dialog.querySelector(".live-game-controls");
    if (close && liveControls) liveControls.appendChild(close);
    else if (close && close.parentElement === backdrop) dialog.insertBefore(close, dialog.firstChild);
  }
  for (const dialog of scopes) {
    // 빈 이벤트 컷 / 실제 로드 실패 이미지만 숨김 (lazy 로딩 중인 정상 이미지는 유지)
    for (const img of dialog.querySelectorAll("img")) {
      if (!img.dataset.emptyGuardBound) {
        img.dataset.emptyGuardBound = "1";
        const hideBroken = () => {
          const box = img.closest(".nir-event-cut") || img.parentElement;
          img.style.display = "none";
          if (box && box !== dialog && !(box.textContent || "").trim()) {
            box.style.display = "none";
          }
        };
        if (!img.getAttribute("src")) hideBroken();
        else img.addEventListener("error", hideBroken, { once: true });
      }
    }
    for (const el of dialog.querySelectorAll(".nir-event-cut, .event-cut, .offseason-cut, .draft-cut")) {
      if (el === dialog || el.dataset.emptyBoxChecked === "1") continue;
      if (el.children.length === 0 && !(el.textContent || "").trim()) {
        el.dataset.emptyBoxChecked = "1";
        el.style.display = "none";
      }
    }

    if (!dialog.classList.contains("modal-dialog")) continue;
    // 시즌 결산 전적 표기에 무승부(승·패·무) 누락 없이 보강
    const myTeam = state.league?.teams?.find((tm) => tm?.isPlayerTeam || tm?.name === state.player?.teamName);
    const lastHist = Array.isArray(state.player?.careerHistory) && state.player.careerHistory.length > 0
      ? state.player.careerHistory[state.player.careerHistory.length - 1]
      : null;
    const rec = myTeam?.record ?? lastHist?.teamRecord ?? null;
    if (rec && typeof rec.w === "number" && typeof rec.l === "number") {
      const ties = Number(rec.t ?? 0);
      const walker = document.createTreeWalker(dialog, NodeFilter.SHOW_TEXT);
      let tn;
      while ((tn = walker.nextNode())) {
        const val = tn.nodeValue || "";
        if (/\d+\s*승\s*\d+\s*패/.test(val) && !/\d+\s*무/.test(val)) {
          tn.nodeValue = val.replace(/(\d+\s*승\s*\d+\s*패)/, `$1 ${ties}무`);
        } else if (/\b\d+W\s*[-·]?\s*\d+L\b/.test(val) && !/\b\d+T\b/.test(val)) {
          tn.nodeValue = val.replace(/(\b\d+W\s*[-·]?\s*\d+L)\b/, `$1 ${ties}T`);
        }
      }
    }
  }
}

function clearActiveToasts() {
  if (typeof document === "undefined") return;
  toastQueue = toastQueue.filter(toast => toast.kind === "bad");
  const stack = document.querySelector(".kairo-toast-stack");
  if (!stack) return;
  stack.replaceChildren();
  if (toastQueue.length === 0) stack.remove();
}

if (typeof window !== "undefined") {
  window.addEventListener("nir:route", event => {
    if (event.detail?.view !== "weekly") clearActiveToasts();
  });
}

function ensureWeeklyUiGuards() {
  if (!weeklyDomObserverInstalled && typeof document !== "undefined" && typeof MutationObserver !== "undefined" && document.body) {
    weeklyDomObserverInstalled = true;
    new MutationObserver(() => normalizeWeeklyModalAndSummaryDom()).observe(document.body, { childList: true, subtree: true });
  }
}

function renderTraitsPanel(player, isKo) {
  ensureWeeklyUiGuards();
  const panel = document.createElement("section");
  panel.className = "panel traits-panel";
  panel.style.padding = "10px";

  const h = document.createElement("h2");
  h.style.cssText = "margin:0 0 6px; font-size:13px; color:var(--accent-2);";
  h.textContent = isKo ? "보유 특능 & 성향" : "Traits & DNA";
  panel.appendChild(h);

  const row = document.createElement("div");
  row.className = "trait-pill-row";
  const db = getMasterDb();
  const ids = [...new Set([...(player.catalogTraits ?? []), ...(player.traits ?? [])])];

  if (ids.length === 0) {
    const empty = document.createElement("span");
    empty.className = "muted small";
    empty.textContent = isKo ? "시즌 활약을 통해 특수능력을 획득하세요." : "Earn Blue/Gold traits via seasonal milestones.";
    row.appendChild(empty);
  } else {
    const visibleIds = traitsExpanded ? ids.slice(0, 8) : ids.slice(0, 3);
    for (const id of visibleIds) {
      const def = db?.traits?.byId?.get(id);
      const pill = document.createElement("span");
      const rawGrade = id === "nemesis_slayer_blue" || def?.grade === "purple" ? "purple" : (def?.grade ?? "blue");
      const safeGrade = (rawGrade === "blue" || rawGrade === "gold" || rawGrade === "red" || rawGrade === "purple") ? rawGrade : "blue";
      pill.className = `trait-pill grade-${safeGrade}`;
      const badge = document.createElement("img");
      badge.className = "pixel-canvas";
      badge.width = 14;
      badge.height = 14;
      badge.alt = "";
      badge.src = getIconAsset(`trait_badge_${safeGrade}`);
      badge.style.verticalAlign = "middle";
      badge.style.marginRight = "4px";
      pill.appendChild(badge);
      const labelStr = def
        ? localizedField(def, "name", isKo ? "ko" : "en")
        : resolveRegressionTraitLabel(id, isKo);
      pill.appendChild(document.createTextNode(labelStr));
      row.appendChild(pill);
    }
    if (ids.length > 3) {
      const hiddenCount = Math.min(ids.length, 8) - 3;
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "trait-expand-btn";
      moreBtn.textContent = traitsExpanded
        ? (isKo ? "접기" : "Less")
        : `+${hiddenCount}`;
      moreBtn.addEventListener("click", () => {
        traitsExpanded = !traitsExpanded;
        const parent = panel.parentElement;
        if (parent) {
          parent.dataset.sig = "";
          panel.replaceWith(renderTraitsPanel(player, isKo));
        }
      });
      row.appendChild(moreBtn);
    }
  }
  panel.appendChild(row);

  // 좌측 선수 카드 재능 칸에 보조 재능(talent2 / talents[1])이 있으면 '만능형 · 파워형' 형태로 병기
  const primaryTalent = player?.talents?.[0] || player?.talent || null;
  const secondTalent = player?.talent2 || (Array.isArray(player?.talents) && player.talents.length > 1 ? player.talents[1] : null);
  if (primaryTalent && secondTalent && secondTalent !== primaryTalent) {
    queueMicrotask(() => {
      const col = panel.parentElement;
      if (!col) return;
      const t1Label = resolveTalentLabel(primaryTalent, isKo);
      const t2Label = resolveTalentLabel(secondTalent, isKo);
      if (!t1Label || !t2Label) return;
      const combined = `${t1Label} · ${t2Label}`;
      const walker = document.createTreeWalker(col, NodeFilter.SHOW_TEXT);
      let tn;
      while ((tn = walker.nextNode())) {
        const txt = (tn.nodeValue || "").trim();
        if (txt === t1Label) {
          tn.nodeValue = tn.nodeValue.replace(t1Label, combined);
          break;
        }
      }
    });
  }

  return panel;
}

function renderAbsHudPanel(telemetry, isKo) {
  const box = document.createElement("section");
  box.className = "abs-hud-card";

  const zone = document.createElement("div");
  zone.className = "abs-zone-box";
  const dot = document.createElement("div");
  dot.className = "abs-zone-dot";
  const xPct = Math.max(10, Math.min(90, 50 + (telemetry?.xNorm ?? 0) * 32));
  const yPct = Math.max(10, Math.min(90, 50 - (telemetry?.zNorm ?? 0) * 32));
  dot.style.left = `${xPct}%`;
  dot.style.top = `${yPct}%`;
  dot.style.background = telemetry?.isStrike ? "#ef4444" : "#38bdf8";
  dot.style.boxShadow = telemetry?.isBorderlineClip ? "0 0 6px #facc15" : "none";
  zone.appendChild(dot);

  const info = document.createElement("div");
  info.style.flex = "1";
  info.style.minWidth = "0";
  const callTxt = !telemetry
    ? (isKo ? "ABS 대기 중" : "ABS Ready")
    : telemetry.isStrike
      ? (telemetry.isBorderlineClip ? (isKo ? "ABS 보더라인 스트라이크!" : "ABS Borderline Strike!") : (isKo ? "ABS 스트라이크" : "ABS Strike"))
      : (isKo ? "볼 판정" : "Ball Outside");
  const clock = telemetry?.pitchClockSec ?? 18;
  info.innerHTML = `<div style="font-weight:800; color:var(--accent-2)">KBO ABS · ${clock}s Clock</div><div class="muted">${callTxt}</div>`;

  box.appendChild(zone);
  box.appendChild(info);
  return box;
}

function renderMediaTickerPanel(feed, isKo) {
  const panel = document.createElement("section");
  panel.className = "panel media-ticker-panel";
  panel.style.padding = "10px";

  const h = document.createElement("h2");
  h.style.cssText = "margin:0 0 6px; font-size:13px; color:var(--accent);";
  h.textContent = isKo ? "구단 뉴스 & 야구 커뮤니티" : "Clubhouse Wire & Fan Buzz";
  h.title = h.textContent;
  panel.appendChild(h);

  const list = document.createElement("div");
  list.className = "media-ticker-list";
  const items = Array.isArray(feed) ? feed.slice(0, 5) : [];
  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted small";
    empty.textContent = isKo ? "첫 공식 경기 후 기사와 팬 반응이 올라옵니다." : "Press headlines appear after game days.";
    list.appendChild(empty);
  } else {
    for (const item of items) {
      const row = document.createElement("div");
      row.className = "media-ticker-item";
      const head = document.createElement("div");
      head.style.fontWeight = "700";
      head.textContent = item.headline || "";
      head.title = head.textContent;
      row.appendChild(head);
      if (item.comments?.[0]) {
        const com = document.createElement("div");
        com.className = "muted";
        com.textContent = `> ${item.comments[0]}`;
        row.appendChild(com);
      }
      list.appendChild(row);
    }
  }
  panel.appendChild(list);
  return panel;
}

function renderV2QuickActionsBar(player, route, isKo) {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.cssText = "padding:8px 10px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;";

  const moneyTxt = document.createElement("span");
  moneyTxt.style.cssText = "font-size:12px; font-weight:700; color:var(--good);";
  const bal = Number(player.money ?? 0).toLocaleString();
  moneyTxt.textContent = isKo ? `자금: ${bal}` : `Funds: ${bal}`;
  panel.appendChild(moneyTxt);

  const btnGroup = document.createElement("div");
  btnGroup.style.cssText = "display:flex; gap:6px; flex-wrap:wrap;";

  const shopBtn = document.createElement("button");
  shopBtn.type = "button";
  shopBtn.id = "open-career-shop-quick-btn";
  shopBtn.style.cssText = "font-size:11px; padding:5px 8px; display:inline-flex; align-items:center; gap:5px;";
  shopBtn.textContent = isKo ? "🛍️ 구단 상점 (28종)" : "🛍️ Career Shop";
  shopBtn.addEventListener("click", () => {
    state.paused = true;
    saveGame();
    route("shop", { mode: "career", returnView: "weekly" });
  });
  btnGroup.appendChild(shopBtn);

  const milCheck = checkMilitaryTrigger(player, { allowEarlyVolunteer: true });
  if (milCheck.eligible && !player.militaryDone && !player.militaryAttemptedThisSeason && player.stage !== "sangmu") {
    const milBtn = document.createElement("button");
    milBtn.type = "button";
    milBtn.id = "early-sangmu-btn";
    milBtn.textContent = t("v2.applySangmu");
    milBtn.style.cssText = "font-size:11px; padding:5px 8px; border-color:var(--accent-2); color:var(--accent-2);";
    milBtn.addEventListener("click", () => {
      const res = applyMilitaryService(player, "sangmu", { midSeason: true });
      const msg = res?.passed === false
        ? t("military.deferred")
        : t("military.completed", { option: t("military.option." + (res?.option || "sangmu")) });
      pushToast(msg, res?.passed === false ? "warn" : "good");
      saveGame();
      route("weekly");
    });
    btnGroup.appendChild(milBtn);
  }

  panel.appendChild(btnGroup);
  return panel;
}

export { rollClutchFallback } from "../systems/clutchAtBat.js";

function showClutchModalIfNeeded(route) {
  const pending = state.pendingClutch;
  if (!pending?.scenario) return;
  if (document.querySelector("dialog[data-modal='clutch']")) return;

  if (pending._wasPaused == null) pending._wasPaused = state.paused;
  state.paused = true;
  const isKo = getLocale() === "ko";
  const scen = pending.scenario;
  const game = pending.game && state.season?.weekResults?.[pending.game.gameIndex];
  const clutch = game?.clutch;
  const rival = pending.rivalId ? findRivalById(pending.rivalId, state) : null;
  const nemesisEntry = rival ? state.regression?.nemesisLedger?.[rival.id] : null;
  const isPastNemesis = Boolean(
    nemesisEntry && !nemesisEntry.avenged && (Number(nemesisEntry.losses ?? nemesisEntry.defeatCount ?? 1) >= 1)
  );
  const nemesisLosses = Math.max(1, Number(nemesisEntry?.losses ?? nemesisEntry?.defeatCount ?? 1));

  const dialog = document.createElement("dialog");
  dialog.className = isPastNemesis ? "nir-modal is-nemesis-duel" : "nir-modal";
  dialog.dataset.modal = "clutch";
  dialog.dataset.noDismiss = "1";
  dialog.setAttribute("aria-labelledby", "clutch-modal-title");

  const ctxChip = createModalContextChip(isKo);
  if (ctxChip) dialog.appendChild(ctxChip);

  if (isPastNemesis && rival) {
    const nemBanner = document.createElement("div");
    nemBanner.className = "clutch-nemesis-banner";
    const rNameBanner = isKo ? (rival.nameKo || rival.nameEn) : (rival.nameEn || rival.nameKo);
    const rNickBanner = isKo && rival.nicknameKo ? ` "${rival.nicknameKo}"` : "";
    nemBanner.textContent = isKo
      ? `🔥 전생 숙적 조우 — ${rNameBanner}${rNickBanner} (전생 패배 ${nemesisLosses}회)`
      : `🔥 PAST-LIFE NEMESIS — ${rNameBanner} (${nemesisLosses} prior defeats)`;
    dialog.appendChild(nemBanner);
  }

  const title = document.createElement("h2");
  title.id = "clutch-modal-title";
  title.style.cssText = "margin:0 0 8px; color:var(--accent-2); font-size:16px;";
  title.textContent = clutch
    ? (isKo ? (scen.role === "pitcher" ? "한 점 차 리드를 지켜라" : "한 점 차를 뒤집어라")
            : (scen.role === "pitcher" ? "Protect the one-run lead" : "Turn the game around"))
    : (isKo ? scen.titleKo : (scen.titleEn || `9th-Inning Clutch Decision (${scen.inning}F/B)`));
  dialog.appendChild(title);

  if (rival) {
    const faceoff = document.createElement("div");
    faceoff.className = "rival-faceoff-card";
    faceoff.appendChild(createNamedPlayerPortrait(rival, { size: 54, expressionKey: "clutch" }));
    const rInfo = document.createElement("div");
    rInfo.className = "rival-faceoff-info";
    const rName = isKo ? (rival.nameKo || rival.nameEn) : (rival.nameEn || rival.nameKo);
    const rNick = isKo && rival.nicknameKo ? ` · "${rival.nicknameKo}"` : "";
    const rNum = rival.appearance?.jerseyNumber ? ` #${rival.appearance.jerseyNumber}` : "";
    const rLine = isKo
      ? (rival.nemesisLines?.onRematch || rival.scoutingReportKo || "")
      : (rival.scoutingReportEn || "Key rival matchup on the line.");
    rInfo.innerHTML = `<div class="rival-faceoff-name">${rName}${rNum}<span class="rival-faceoff-nick">${rNick}</span></div><div class="rival-faceoff-line">${rLine}</div>`;
    faceoff.appendChild(rInfo);
    dialog.appendChild(faceoff);
  }

  // 유료 고급 훈련(트랙맨/1:1 전설 코치) ↔ 클러치 실전 시너지 배지 & 멘탈/컨디션 임시 부스트
  const paidCounts = state.season?.paidTrainCounts ?? {};
  const hasProPrep = (paidCounts.TRN_TRACKMAN_BIO ?? 0) > 0 || (paidCounts.TRN_LEGEND_1ON1 ?? 0) > 0;
  if (hasProPrep) {
    const pitchHint = rival?.signaturePitches?.primary || "fastball";
    const prepBadge = document.createElement("div");
    prepBadge.className = "clutch-synergy-badge";
    prepBadge.textContent = isKo
      ? `📊 트랙맨/전설코치 분석 활성 · 상대 주무기 예측(${pitchHint}) · 승부 집중력 +6%`
      : `📊 Pro Lab Intel Active · Pitch Tendency (${pitchHint}) · Clutch Focus +6%`;
    dialog.appendChild(prepBadge);
    if (state.player && !pending._proPrepApplied) {
      state.player.condition = Math.min(100, (state.player.condition ?? 50) + 6);
      pending._proPrepApplied = true;
    }
  }

  const desc = document.createElement("p");
  desc.className = "small";
  desc.style.cssText = "margin:0 0 10px; line-height:1.45;";
  if (clutch) {
    const bases = clutch.runners.flatMap((on, i) => on ? [isKo ? `${i + 1}루` : ["1st", "2nd", "3rd"][i]] : []);
    const score = `${game.away.team.name} ${clutch.away} : ${clutch.home} ${game.home.team.name}`;
    // 상황 줄과 스코어 줄을 나눠 팀명이 중간에서 끊기지 않게 한다.
    const situation = document.createElement("span");
    situation.style.display = "block";
    situation.textContent = isKo
      ? `${clutch.inning}회${clutch.half === "top" ? "초" : "말"} · ${clutch.outs}아웃 · 주자 ${bases.join(", ")}`
      : `${clutch.half === "top" ? "Top" : "Bottom"} ${clutch.inning} · ${clutch.outs} outs · On ${bases.join(", ")}`;
    const scoreLine = document.createElement("span");
    scoreLine.style.cssText = "display:block; word-break:keep-all;";
    scoreLine.textContent = score;
    desc.append(situation, scoreLine);
  } else {
    desc.textContent = isKo
      ? scen.situationKo
      : `High-leverage ${scen.inning}th inning showdown with ${scen.outs} outs. Pick your tactical approach!`;
  }
  dialog.appendChild(desc);

  const optsWrap = document.createElement("div");
  optsWrap.className = "stack modal-options";
  optsWrap.style.gap = "6px";

  const liveStageWrap = document.createElement("div");
  liveStageWrap.id = "clutch-live-stage";
  liveStageWrap.hidden = true;
  liveStageWrap.style.marginBottom = "8px";

  const resultBox = document.createElement("div");
  resultBox.hidden = true;
  resultBox.style.cssText = "padding:10px; border-radius:8px; background:var(--panel-2); border:1px solid var(--border); margin-top:8px;";

  const applyClutchOutcomeAndShow = (resolution, outcome) => {
    if (!resolution) return;
    const success = resolution.won ?? outcome.success;
    sfx("clutchHeartbeatStop");
    sfx(outcome.audioCue || (outcome.success ? "good" : "out"));
    for (const [k, delta] of Object.entries(outcome.statDelta || {})) {
      const grp = BATTER_STATS.includes(k) ? "batter" : PITCHER_STATS.includes(k) ? "pitcher" : null;
      if (grp && state.player[grp]?.[k] != null) {
        const cap = getPlayerStatCap(state.player, k);
        state.player[grp][k] = +Math.min(cap, state.player[grp][k] + delta).toFixed(1);
      }
    }
    if (outcome.fameDelta) addFame(state.player, outcome.fameDelta);
    if (isPastNemesis && success && nemesisEntry && !nemesisEntry.avenged) {
      nemesisEntry.avenged = true;
      nemesisEntry.avengedCount = Number(nemesisEntry.avengedCount ?? 0) + 1;
      saveRegressionMeta();
      addFame(state.player, 15);
      sfx("milestone");
      dialog.classList.remove("nir-clutch-shake");
      void dialog.offsetWidth;
      dialog.classList.add("nir-clutch-shake");
      const revMsg = isKo ? "⚔️ 전생 설욕 완료! (명성 +15)" : "⚔️ PAST-LIFE NEMESIS AVENGED! (Fame +15)";
      const revengeBanner = document.createElement("div");
      revengeBanner.className = "clutch-revenge-banner";
      revengeBanner.textContent = revMsg;
      resultBox.appendChild(revengeBanner);
      pushToast(revMsg, "good");
    }
    optsWrap.hidden = true;
    liveStageWrap.hidden = true;
    resultBox.hidden = false;
    const resultTitle = document.createElement("div");
    resultTitle.style.fontWeight = "800";
    resultTitle.style.color = success ? "var(--good)" : "var(--bad)";
    resultTitle.textContent = resolution.summary || outcome.headline;
    const playByPlay = document.createElement("div");
    playByPlay.className = "small muted";
    playByPlay.style.marginTop = "4px";
    playByPlay.textContent = outcome.playByPlay;
    resultBox.append(resultTitle, playByPlay);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "primary";
    closeBtn.style.cssText = "width:100%; margin-top:8px;";
    closeBtn.textContent = isKo ? "계속" : "Continue";
    closeBtn.addEventListener("click", () => {
      const restorePaused = pending._wasPaused ?? true;
      state.paused = restorePaused;
      if (dialog.open && typeof dialog.close === "function") dialog.close("done");
      dialog.remove();
      playBgm("game");
      saveGame();
      route("weekly");
    });
    resultBox.appendChild(closeBtn);
    closeBtn.setAttribute("aria-describedby", "clutch-result-summary");
    resultTitle.id = "clutch-result-summary";
    closeBtn.focus();
    saveGame();
  };

  const liveBtn = document.createElement("button");
  liveBtn.type = "button";
  liveBtn.id = "clutch-play-live-btn";
  liveBtn.className = "primary";
  liveBtn.style.cssText = "text-align:center; padding:9px 12px; font-weight:800;";
  liveBtn.textContent = t(scen.role === "pitcher" ? "homerunDerby.directClutchBtnPitch" : "homerunDerby.directClutchBtn");
  liveBtn.addEventListener("click", async () => {
    liveBtn.hidden = true;
    optsWrap.hidden = true;
    if (!clutch) desc.hidden = true;
    liveStageWrap.hidden = false;
    liveStageWrap.innerHTML = "";
    const duelMode = scen.role === "pitcher" ? "pit" : "bat";
    let opponent = null;
    if (pending.game && Array.isArray(state.league?.teams)) {
      const homeTeam = getTeamById(state.league, pending.game.home);
      const awayTeam = getTeamById(state.league, pending.game.away);
      opponent = homeTeam?.isPlayerTeam ? awayTeam : awayTeam?.isPlayerTeam ? homeTeam : null;
    }
    const scene = createPOVScene(duelMode, {
      player: state.player,
      opponentColors: opponentUniformColors(opponent)
        ?? opponentUniformColors(getClubById(opponent?.clubId)),
      showOuts: true,
      showInlineControls: true,
    });
    liveStageWrap.appendChild(scene.el);
    const destroyScene = () => scene.destroy();
    dialog.addEventListener("nir:modal-close", destroyScene, { once: true });
    const paRes = await runInteractiveAtBat({
      scene,
      mode: duelMode,
      player: state.player,
      initialBalls: 0,
      initialStrikes: 0,
      outs: scen.outs ?? 0,
      showOuts: true,
      showInlineControls: true,
      allowQuickSkip: true,
    });
    dialog.removeEventListener("nir:modal-close", destroyScene);
    scene.destroy();
    if (!dialog.isConnected || !dialog.open) return;
    const usedFallback = paRes.skipped || paRes.cancelled;
    const resolution = resolvePendingClutch(paRes.outcomeType, { skipped: usedFallback, live: true });
    if (!resolution) return;
    const outType = resolution.outcomeType;
    const isPitcher = duelMode === "pit";
    const success = resolution.won ?? (isPitcher
      ? (outType === "K" || outType === "OUT")
      : (outType === "HR" || outType === "3B" || outType === "2B" || outType === "1B" || outType === "BB"));
    const statDelta = {};
    if (success) {
      if (isPitcher) {
        statDelta.mental = 2;
        statDelta.control = 1.5;
      } else {
        statDelta.contact = 1.5;
        if (outType === "HR" || outType === "2B" || outType === "3B") statDelta.power = 2;
        if (outType === "BB") statDelta.eye = 2;
      }
    } else {
      statDelta.mental = 0.5;
    }
    const headline = isKo
      ? (success ? (scen.heroHeadlineKo || scen.titleKo) : (scen.failHeadlineKo || scen.titleKo))
      : `${scen.titleEn || "Clutch Showdown"}: ${success ? "CLUTCH HERO" : "HEARTBREAK"} (${outType})`;
    const formatPitchLogSummary = (log) => {
      if (!Array.isArray(log) || log.length === 0) return "";
      const labels = log.map((p) => {
        const ct = p.callType;
        const swung = p.pitchAction === "swing" || p.grade !== "TAKE";
        if (ct === "BALL" || ct === "BB") return isKo ? "볼" : "Ball";
        if (ct === "STRIKE") return swung ? (isKo ? "헛스윙S" : "Swinging S") : (isKo ? "루킹S" : "Looking S");
        if (ct === "FOUL") return isKo ? "파울" : "Foul";
        if (ct === "K") return swung ? (isKo ? "헛스윙삼진" : "Swinging K") : (isKo ? "루킹삼진" : "Looking K");
        return isKo ? "인플레이" : "In Play";
      });
      return `: ${labels.join(" → ")}`;
    };
    const seqStr = formatPitchLogSummary(paRes.pitchLog);
    const playByPlay = usedFallback
      ? (isKo ? `자동 승부 결과 [${t("event." + outType)}]` : `Auto-resolved PA [${t("event." + outType)}]`)
      : (isKo
        ? `직접 승부 결과 [${t("event." + outType)}] (${paRes.balls}B-${paRes.strikes}S · ${paRes.pitchesThrown}구${seqStr})`
        : `Live Duel Result [${t("event." + outType)}] (${paRes.balls}B-${paRes.strikes}S · ${paRes.pitchesThrown} pitches${seqStr})`);
    const audioCue = success
      ? (outType === "HR" ? "hrFanfare" : isPitcher ? "strikeoutSiren" : "batCrack")
      : (outType === "K" ? "strikeoutSiren" : "brokenBat");
    applyClutchOutcomeAndShow(resolution, {
      success,
      outcomeType: outType,
      statDelta,
      fameDelta: success ? (usedFallback ? 7 : 8) : -1,
      audioCue,
      headline,
      playByPlay,
    });
  });
  optsWrap.appendChild(liveBtn);

  for (const opt of scen.tacticalOptions) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.style.cssText = "text-align:left; padding:8px 10px;";
    btn.textContent = describeClutchOption(opt, clutch ?? scen);
    btn.addEventListener("click", () => {
      const outcome = resolveClutchDecision(scen, opt.id, state.player, rival, Math.random, isKo ? "ko" : "en");
      applyClutchOutcomeAndShow(resolvePendingClutch(outcome.outcomeType), outcome);
    });
    optsWrap.appendChild(btn);
  }

  dialog.appendChild(optsWrap);
  dialog.appendChild(liveStageWrap);
  dialog.appendChild(resultBox);
  let clutchCleaned = false;
  const cleanupClutch = () => {
    if (clutchCleaned) return;
    clutchCleaned = true;
    sfx("clutchHeartbeatStop");
    playBgm("game");
    if (!state.pendingClutch) state.paused = pending._wasPaused ?? true;
  };
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
  });
  dialog.addEventListener("close", cleanupClutch);
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === "function") {
    dialog.showModal();
  }
  if (pending.game) saveGame();
  playBgm("clutch");
  sfx("clutchHeartbeatStart");
}

function showDilemmaModalIfNeeded(route) {
  const pending = state.pendingDilemma;
  const ev = pending?.event;
  if (!ev) return;
  if (document.querySelector("dialog[data-modal='dilemma']") || document.querySelector("dialog[open]")) return;

  if (pending._wasPaused == null) pending._wasPaused = state.paused;
  state.paused = true;
  const isKo = getLocale() === "ko";

  const dialog = document.createElement("dialog");
  dialog.className = "nir-modal";
  dialog.dataset.modal = "dilemma";
  dialog.dataset.noDismiss = "1";
  dialog.setAttribute("aria-labelledby", "dilemma-modal-title");

  const ctxChip = createModalContextChip(isKo);
  if (ctxChip) dialog.appendChild(ctxChip);

  const h = document.createElement("h2");
  h.id = "dilemma-modal-title";
  h.style.cssText = "margin:0 0 8px; color:var(--accent-2); font-size:16px;";
  h.textContent = isKo ? (ev.titleKo || "시즌 중 돌발 딜레마") : (ev.titleEn || `Season Dilemma (${t("stage." + state.player.stage)})`);
  dialog.appendChild(h);

  const rawTag = `${ev.category || ""} ${ev.titleKo || ""} ${ev.storyKo || ""}`;
  const npcKey = /부상|재활|통증|병원|컨디션/.test(rawTag)
    ? "doctor"
    : /언론|기자|인터뷰|팬|커뮤니티/.test(rawTag)
      ? "reporter"
      : /스카우트|스카웃|트라이아웃|드래프트|포스팅|FA|이적/.test(rawTag)
        ? "scout"
        : /훈련|트레이너|체력|웨이트/.test(rawTag)
          ? "trainer"
          : "coach";
  const npcRow = document.createElement("div");
  npcRow.className = "npc-dialogue-row";
  npcRow.appendChild(createNpcPortrait(npcKey, { size: 48, expressionKey: "normal" }));

  const story = document.createElement("p");
  story.className = "small";
  story.style.cssText = "margin:0; line-height:1.45; flex:1; min-width:0;";
  story.textContent = isKo
    ? (ev.storyKo || "")
    : (ev.storyEn || "A high-impact clubhouse turning point has arrived. Choose your response!");
  npcRow.appendChild(story);
  dialog.appendChild(npcRow);

  const optsWrap = document.createElement("div");
  optsWrap.className = "stack modal-options";
  optsWrap.style.gap = "6px";

  const resultBox = document.createElement("div");
  resultBox.hidden = true;
  resultBox.style.cssText = "padding:10px; border-radius:8px; background:var(--panel-2); border:1px solid var(--border); margin-top:8px;";

  const choices = Array.isArray(ev.choices) ? ev.choices : [];
  choices.forEach((ch, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.style.cssText = "text-align:left; padding:9px 10px; font-weight:700;";
    btn.textContent = isKo
      ? (ch.labelKo || `선택 ${idx + 1}`)
      : (ch.labelEn || (idx === 0 ? "Commit All-Out" : "Play It Safe"));
    btn.addEventListener("click", () => {
      const res = applyDilemmaOutcome(state.player, ev, idx);
      sfx(res.tier === "bad" ? "out" : "good");
      optsWrap.hidden = true;
      resultBox.hidden = false;
      const changesTxt = Object.entries(res.statChanges || {})
        .map(([k, v]) => `${t("stat." + k)} ${v > 0 ? `+${v}` : v}`)
        .join(" · ");
      const tierColor = res.tier === "great" ? "var(--good)" : res.tier === "bad" ? "var(--bad)" : "var(--accent-2)";
      const headline = res.tier === "great"
        ? (isKo ? "대성공!" : "Great Outcome!")
        : res.tier === "bad"
          ? (isKo ? "악재 발생" : "Setback")
          : (isKo ? "무난한 결과" : "Steady Outcome");
      resultBox.innerHTML = `<div style="font-weight:800; color:${tierColor}">${headline}</div>`
        + `<div class="small" style="margin-top:4px">${isKo ? (res.resultTextKo || "") : (res.resultTextEn || changesTxt || "Outcome applied.")}</div>`
        + (changesTxt ? `<div class="small muted" style="margin-top:4px">${changesTxt}</div>` : "");

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "primary";
      closeBtn.style.cssText = "width:100%; margin-top:8px;";
      closeBtn.textContent = isKo ? "계속" : "Continue";
      closeBtn.addEventListener("click", () => {
        const restorePaused = pending._wasPaused ?? true;
        state.pendingDilemma = null;
        state.paused = restorePaused;
        if (dialog.open && typeof dialog.close === "function") dialog.close("done");
        dialog.remove();
        saveGame();
        route("weekly");
      });
      resultBox.appendChild(closeBtn);
    });
    optsWrap.appendChild(btn);
  });

  dialog.appendChild(optsWrap);
  dialog.appendChild(resultBox);
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
  });
  dialog.addEventListener("close", () => {
    if (state.pendingDilemma) {
      const restorePaused = pending._wasPaused ?? true;
      state.pendingDilemma = null;
      state.paused = restorePaused;
    }
  });
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
}


let gearAcquiredObserver = null;

function watchGearAcquired(route) {
  if (!gearAcquiredObserver) {
    gearAcquiredObserver = new MutationObserver(() => {
      if (state.view !== "weekly") {
        gearAcquiredObserver.disconnect();
        gearAcquiredObserver = null;
        return;
      }
      showGearAcquiredModalIfNeeded(route);
    });
    // Native dialogs drop the open attribute; legacy overlays are removed.
    gearAcquiredObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ["open"],
    });
  }
  if (peekGearAcquired().length) {
    queueMicrotask(() => showGearAcquiredModalIfNeeded(route));
  }
}

function showGearAcquiredModalIfNeeded(route) {
  if (state.view !== "weekly") return;
  const trophies = peekGearAcquired();
  if (!trophies.length) return;
  // Weekly live at-bats are hosted by the clutch dialog or a match backdrop.
  if (document.querySelector("dialog[open], dialog[data-modal='gear-acquired'], body > .modal-backdrop")) return;

  const dialog = document.createElement("dialog");
  dialog.dataset.modal = "gear-acquired";
  dialog.className = "nir-modal modal-dialog";
  dialog.setAttribute("aria-labelledby", "gear-acquired-title");
  dialog.setAttribute("aria-describedby", "gear-acquired-prompt");

  const heading = document.createElement("h2");
  heading.id = "gear-acquired-title";
  heading.textContent = t("weekly.gearAcquiredTitle");

  const list = document.createElement("ul");
  list.style.cssText = "margin:0 0 12px; padding:0; list-style:none;";
  const locale = getLocale();
  for (const trophy of trophies) {
    const row = document.createElement("li");
    row.style.cssText = "display:flex; align-items:center; gap:8px; padding:4px 0;";
    const icon = document.createElement("img");
    icon.src = trophy.icon;
    icon.alt = "";
    icon.width = icon.height = 32;
    const details = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = localizedField(trophy, "name", locale);
    const effect = document.createElement("div");
    effect.className = "small muted";
    effect.textContent = localizedField(trophy, "desc", locale);
    details.append(name, effect);
    row.append(icon, details);
    list.appendChild(row);
  }

  const prompt = document.createElement("p");
  prompt.id = "gear-acquired-prompt";
  prompt.className = "small";
  prompt.textContent = t("weekly.gearAcquiredPrompt");

  const actions = document.createElement("div");
  actions.style.cssText = "display:grid; grid-template-columns:1fr 1fr; gap:8px;";
  const go = document.createElement("button");
  go.type = "button";
  go.className = "primary";
  go.autofocus = true;
  go.textContent = t("weekly.gearAcquiredGo");
  go.addEventListener("click", () => {
    dialog.close();
    route("shop", { mode: "rebirth", tab: "gear" });
  });

  const later = document.createElement("button");
  later.type = "button";
  later.textContent = t("weekly.gearAcquiredLater");
  later.addEventListener("click", () => dialog.close());

  actions.append(go, later);
  dialog.append(heading, list, prompt, actions);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.appendChild(dialog);
  dialog.showModal();
  drainGearAcquired();
}

function showGearRebuyModalIfNeeded(route) {
  if (!Array.isArray(state.pendingGearRebuy) || state.pendingGearRebuy.length === 0) return;
  // 평일 진행 중에는 흐름 끊김을 막기 위해 주말 종료 시점(dayIndex === 0) 또는 시즌 종료 시 일괄 노출
  if (state.season && !state.season.finished && (state.season.dayIndex ?? 0) > 0) return;
  if (document.querySelector("dialog[data-modal='gear-rebuy']") || document.querySelector("dialog[open]")) return;
  const player = state.player;
  if (!player) return;

  state.paused = true;
  const entry = state.pendingGearRebuy[0];
  const isKo = getLocale() === "ko";
  const itemName = isKo ? (entry.nameKo || entry.itemId) : (entry.nameEn || entry.nameKo || entry.itemId);
  const price = Number(entry.price ?? 0);
  const balance = Number(player.money ?? 0);
  const canAfford = balance >= price;
  const formatAmount = amount => {
    if (isKo && entry.currency !== "USD_MAN") return formatKoreanMoney(amount);
    const unit = entry.currency === "USD_MAN" ? (isKo ? "만$" : "0K$") : "0KW";
    return `${Math.round(amount).toLocaleString()}${unit}`;
  };

  const dialog = document.createElement("dialog");
  dialog.dataset.modal = "gear-rebuy";
  dialog.dataset.noDismiss = "1";
  dialog.className = "modal-dialog";
  dialog.style.maxWidth = "360px";

  const h = document.createElement("h2");
  h.textContent = isKo ? "장비 내구도 소진" : "Gear Worn Out";
  dialog.appendChild(h);

  const p = document.createElement("p");
  p.className = "small";
  p.style.cssText = "margin:0 0 10px; line-height:1.5;";
  p.textContent = isKo
    ? `"${itemName}"의 내구도가 모두 소모되었습니다. ${formatAmount(price)}에 재구매하시겠습니까? (현재 보유: ${formatAmount(balance)})`
    : `"${itemName}" has worn out. Repurchase for ${formatAmount(price)}? (Balance: ${formatAmount(balance)})`;
  dialog.appendChild(p);

  const autoLbl = document.createElement("label");
  autoLbl.style.cssText = "display:flex; align-items:center; gap:6px; margin:0 0 12px; font-size:12px; cursor:pointer;";
  const autoChk = document.createElement("input");
  autoChk.type = "checkbox";
  autoChk.checked = Boolean(getSetting("autoRebuyGear"));
  autoChk.addEventListener("change", () => setSetting("autoRebuyGear", autoChk.checked));
  const autoSpan = document.createElement("span");
  autoSpan.textContent = isKo ? "다음부터 내구도 소진 시 자동 재구매" : "Auto-repurchase worn-out gear from now on";
  autoLbl.append(autoChk, autoSpan);
  dialog.appendChild(autoLbl);

  const actions = document.createElement("div");
  actions.style.cssText = "display:grid; grid-template-columns:1fr 1fr; gap:8px;";

  const closeAndNext = () => {
    state.pendingGearRebuy.shift();
    if (dialog.open) dialog.close();
    dialog.remove();
    if (!Array.isArray(state.pendingGearRebuy) || state.pendingGearRebuy.length === 0) {
      if (!state.season?.finished) state.paused = false;
    }
    saveGame();
    route("weekly");
  };

  const rebuyBtn = document.createElement("button");
  rebuyBtn.type = "button";
  rebuyBtn.className = "primary";
  rebuyBtn.disabled = !canAfford;
  rebuyBtn.textContent = canAfford
    ? (isKo ? "재구매" : "Repurchase")
    : (isKo ? "자금 부족" : "Insufficient Funds");
  rebuyBtn.addEventListener("click", () => {
    const res = purchaseCareerShopItem(player, entry.itemId);
    if (res.ok) {
      pushToast(isKo ? `${itemName} 재구매 완료!` : `Repurchased ${itemName}!`, "good");
    }
    closeAndNext();
  });

  const skipBtn = document.createElement("button");
  skipBtn.type = "button";
  skipBtn.textContent = isKo ? "구매 안 함" : "Skip";
  skipBtn.addEventListener("click", closeAndNext);

  actions.append(rebuyBtn, skipBtn);
  dialog.appendChild(actions);
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); closeAndNext(); });
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");
}

function showMentorModalIfNeeded(route) {
  const pending = state.pendingMentor;
  const ev = pending?.event;
  if (!ev) return;
  if (document.querySelector("dialog[data-modal='mentor']") || document.querySelector("dialog[open]")) return;

  if (pending._wasPaused == null) pending._wasPaused = state.paused;
  state.paused = true;
  const isKo = getLocale() === "ko";

  const dialog = document.createElement("dialog");
  dialog.className = "nir-modal";
  dialog.dataset.modal = "mentor";
  dialog.dataset.noDismiss = "1";

  const h = document.createElement("h2");
  h.style.cssText = "margin:0 0 8px; color:var(--accent-2); font-size:16px;";
  h.textContent = isKo ? (ev.titleKo || "전생의 스승과 조우") : (ev.titleEn || "Legacy Mentor Encounter");
  dialog.appendChild(h);

  const mentorRow = document.createElement("div");
  mentorRow.className = "npc-dialogue-row";
  mentorRow.appendChild(createNpcPortrait("mentor", { size: 50, expressionKey: "victory" }));
  const story = document.createElement("p");
  story.className = "small";
  story.style.cssText = "margin:0; line-height:1.45; flex:1; min-width:0;";
  story.textContent = isKo
    ? (ev.storyKo || "")
    : (ev.storyEn || "A veteran coach shares timeless wisdom passed down from your past life.");
  mentorRow.appendChild(story);
  dialog.appendChild(mentorRow);

  const acceptBtn = document.createElement("button");
  acceptBtn.type = "button";
  acceptBtn.className = "primary";
  acceptBtn.style.cssText = "width:100%; padding:10px; font-weight:800;";
  acceptBtn.textContent = isKo ? "전생의 가르침 계승하기" : "Receive Legacy Blessing";
  acceptBtn.addEventListener("click", () => {
    const res = applyLegacyMentorEvent(state.player, ev);
    sfx("good");
    const msg = Object.entries(res.statChanges || {})
      .map(([k, v]) => `${t("stat." + k)} +${v}`)
      .join(", ");
    if (msg) pushToast(`${isKo ? "전생 특훈" : "Legacy"}: ${msg}`, "good");
    const restorePaused = pending._wasPaused ?? true;
    state.pendingMentor = null;
    state.paused = restorePaused;
    if (dialog.open && typeof dialog.close === "function") dialog.close("done");
    dialog.remove();
    saveGame();
    route("weekly");
  });
  dialog.appendChild(acceptBtn);

  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
  });
  dialog.addEventListener("close", () => {
    if (state.pendingMentor) {
      const restorePaused = pending._wasPaused ?? true;
      state.pendingMentor = null;
      state.paused = restorePaused;
    }
  });
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
}

// 토너먼트 결승 모달 — state.pendingFinal 이 있고 아직 모달 안 띄웠으면 발동
// 시즌 중 발생 시 자동 일시정지(사용자가 ▶ 다시 누를 때까지 시즌 멈춤)
function showFinalModalIfNeeded(route) {
  const f = state.pendingFinal;
  if (!f) return;
  // 이미 결승 모달이 떠 있으면 중복 생성 방지 — DOM 존재로 판정.
  // (예전 모듈 플래그 _finalModalShown 은 완료 콜백 미실행 시 true 로 고착되어,
  //  pendingFinal 이 있는데도 모달이 영영 안 떠 시즌 종료 화면으로 못 넘어가고
  //  "마지막 주에서 멈춤" 되는 원인이었음. DOM 기반은 항상 self-heal.)
  if (document.querySelector("[data-modal='final']")) return;

  // 설정 — skipFinalsModal ON 이면 모달 띄우지 않고 자동 시뮬+보상+토스트만.
  if (state.settings?.skipFinalsModal) {
    const result = f.result ?? simulateFinal(state.player, state.league, f.opponent);
    mergeLiveGameStatsOnce(state.player, result);
    const reward = applyFinalReward(state.player, result, f.tournamentKey);
    const my = result.home?.team?.isPlayerTeam ? result.home : result.away;
    const won = result.winner && result.winner === my.team.name;
    const kind = won ? "good" : "info";
    const msg = won
      ? t("weekly.finalsAutoWin", { tournament: t("tournament." + f.tournamentKey) })
      : t("weekly.finalsAutoLose", { tournament: t("tournament." + f.tournamentKey) });
    pushToast(msg, kind);
    if (reward?.mvp) {
      pushToast(t("weekly.mvpAwarded", { tournament: t("tournament." + f.tournamentKey) }), "good");
    }
    state.pendingFinal = null;
    saveGame();
    if (state.season?.finished) route("weekly");
    return;
  }

  // 결승 진출 시 시즌 일시정지 — 직전 상태를 보존했다가 결승 종료 후 복원해서 자동 진행 이어감
  if (f._wasPaused == null) f._wasPaused = state.paused;
  state.paused = true;
  saveGame();

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.dataset.modal = "final";
  if (f.status === "announce") backdrop.dataset.noDismiss = "1";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.position = "relative";
  dialog.style.maxWidth = "360px";

  function rerender() {
    dialog.replaceChildren(...dialog.querySelectorAll(".modal-close"));
    if (f.status === "announce") buildFinalAnnounce(dialog, f, () => {
      // Let the modal manager handle the live stage as a new backdrop.
      backdrop.remove();
      showFinalModalIfNeeded(route);
    });
    else if (f.status === "playing") buildFinalPlaying(dialog, f, rerender);
    else buildFinalResult(dialog, f, () => {
      // 보너스 수령 + 기록 누적 (결승 수동 플레이 포함 시즌·통산 성적 합산)
      mergeLiveGameStatsOnce(state.player, f.result);
      const reward = applyFinalReward(state.player, f.result, f.tournamentKey);
      if (state.regression) evaluateMetaAchievements(state.regression, state.player, state.season);
      if (reward.mvp) {
        pushToast(t("weekly.mvpAwarded", { tournament: t("tournament." + f.tournamentKey) }), "good");
      }
      const restorePaused = f._wasPaused ?? false;
      state.pendingFinal = null;
      state.paused = restorePaused;
      saveGame();
      backdrop.remove();
      route("weekly");
    });
  }
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
  rerender();
}

// phase 1 — 결승 진출 알림
function buildFinalAnnounce(dialog, final, onStart) {
  const h = document.createElement("h2");
  h.textContent = t("weekly.finalAdvance", { tournament: t("tournament." + final.tournamentKey) });
  dialog.appendChild(h);

  const desc = document.createElement("p");
  desc.className = "muted small";
  desc.style.margin = "0 0 8px";
  desc.style.lineHeight = "1.5";
  desc.textContent = t("weekly.finalAdvanceDesc", { opponent: final.opponent.name });
  dialog.appendChild(desc);

  // 출전 여부 — 진입 시점에 한 번 굴려서 stash. 이후 시뮬에 그대로 forcedRoles 로 전달.
  // 1) 투수 출전 굴림 → 출전이면 표시 = "투수"
  // 2) 미출전이면 player.position 으로 출전 + "투수 미출전" 부가 표시
  const myTeam = getPlayerTeam(state.league);
  if (!final.rolesPreroll) {
    // 아마추어/대학 결승 — championship 분기 (팀 SP 1~3등만 등판).
    final.rolesPreroll = decideRolesForGame(state.player, myTeam, { gateType: "championship" });
    saveGame();
  }
  const roles = final.rolesPreroll;
  const lineup = document.createElement("div");
  lineup.className = "small";
  lineup.style.margin = "0 0 14px";
  lineup.style.lineHeight = "1.5";
  lineup.style.padding = "6px 10px";
  lineup.style.background = "var(--panel-2)";
  lineup.style.border = "1px solid var(--border)";
  lineup.style.borderRadius = "6px";
  lineup.appendChild(renderRoleLine(state.player, gameParticipation(state.player, myTeam, roles, final.result)));
  dialog.appendChild(lineup);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "primary";
  btn.textContent = t("weekly.btnStartFinal");
  btn.style.width = "100%";
  btn.style.padding = "12px";
  btn.style.fontWeight = "700";
  btn.addEventListener("click", () => {
    clearActiveToasts();
    // 미리 굴린 roles 를 시뮬에 전달 — UI 표시와 실제 결과 일치 보장.
    final.result ??= simulateFinal(state.player, state.league, final.opponent, final.rolesPreroll);
    final.status = "playing";
    saveGame();   // 새로고침 시 같은 결승을 재시뮬하지 않도록 즉시 저장
    onStart();
  });
  dialog.appendChild(btn);
}

function gameParticipation(player, team, roles, result) {
  if (!result) {
    const bat = roles?.bat ? (predictMainBatStart(team, player) ? "starter" : "bench") : "none";
    const pitch = roles?.pitch ? (roles.pitchRole === "RP" ? "relief" : "starter") : "none";
    return { bat, pitch };
  }

  const main = result.mainPlayer;
  // Older saves have substitution events and box scores without participation status.
  let batStatus = main?.batStatus;
  if (batStatus == null) {
    const enteredFromBench = main?.events?.some(ev => ev.toIsMain && (ev.type === "PH" || ev.type === "PR"));
    batStatus = enteredFromBench ? "bench" : (main?.batterBox?.pa > 0 ? "starter" : "none");
  }
  let pitch = main?.pitchStatus
    ?? (main?.pitcherBox ? (main.roles?.pitchRole === "RP" ? "relief" : "starter") : "none");
  // 투수로 배정됐지만 등판하지 않은 경우도 결장이 아니라 배정 역할(불펜 대기 등)로 표시한다.
  if (pitch === "none" && main?.roles?.pitch) pitch = main.roles.pitchRole === "RP" ? "relief" : "starter";
  let bat = "none";
  if (batStatus === "starter") bat = "starter";
  // 타자로 배정됐지만 선발이 아니면 끝까지 안 나왔어도 "벤치 대기"로 둔다 (결장과 구분).
  else if (batStatus !== "none" || main?.roles?.bat) bat = "bench";
  return { bat, pitch };
}

function renderRoleLine(player, { bat, pitch }) {
  const box = document.createElement("div");
  box.dataset.gameRole = "1";
  box.style.fontWeight = "700";
  if (bat === "none") {
    box.textContent = pitch === "none"
      ? t("weekly.finalRoleAbsent")
      : `${t("weekly.finalRolePitch")} · ${t(pitch === "relief" ? "weekly.finalRoleBullpen" : "weekly.finalRolePitchStart")}`;
  } else {
    const pos = player.position ? t("position." + player.position) : "";
    const parts = [bat === "starter" ? t("weekly.finalRoleBat", { pos }) : t("weekly.finalRoleBench")];
    if (pitch !== "none") parts.push(t("weekly.finalRolePitching"));
    else if (bat === "starter") parts.push(t("weekly.finalRoleNotPitching"));
    box.textContent = parts.join(" · ");
  }
  return box;
}

// 출전 형태 줄을 결승 진입 창과 같은 상자 모양으로 감싼다 (올스타·국제대회 등).
function renderRoleBox(player, participation) {
  const wrap = document.createElement("div");
  wrap.className = "small";
  wrap.style.cssText = "margin:8px 0 12px; line-height:1.5; padding:6px 10px; background:var(--panel-2); border:1px solid var(--border); border-radius:6px;";
  wrap.appendChild(renderRoleLine(player, participation));
  return wrap;
}

// phase 2 — 라이브 진행: 다이아몬드 SVG + 라인 스코어 + 이닝별 점수 라이브 + 메인 이벤트 로그
function buildFinalPlaying(dialog, final, rerender) {
  playLiveGame(dialog, final.result, {
    titleText: t("weekly.finalLiveTitle", { tournament: t("tournament." + final.tournamentKey) }),
    onComplete: result => {
      final.result = result;
      final.status = "result";
      saveGame();
      rerender();
    },
  });
}

// 라이브 경기에서 투구/타석 연출 없이 로그만 남길 이벤트 (타석이 아닌 이벤트).
const NON_PA_PLAYER_EVENTS = new Set(["SB", "CS"]);
export function isLogOnlyLiveEvent(ev) {
  return ev?.role === "system" || NON_PA_PLAYER_EVENTS.has(ev?.type);
}

function getBatterBoxDiff(oldType, newType, oldRuns, newRuns) {
  const getStats = (type, runs) => {
    let ab = 0, h = 0, hr = 0, bb = 0, k = 0, tb = 0;
    if (type === "BB") bb = 1;
    else if (type === "HBP") {}
    else {
      ab = 1;
      if (type === "1B") { h = 1; tb = 1; }
      else if (type === "2B") { h = 1; tb = 2; }
      else if (type === "3B") { h = 1; tb = 3; }
      else if (type === "HR") { h = 1; hr = 1; tb = 4; }
      else if (type === "K") { k = 1; }
    }
    return { ab, h, hr, bb, k, tb, r: (type === "HR" ? 1 : 0), rbi: runs };
  };
  const oldStats = getStats(oldType, oldRuns);
  const newStats = getStats(newType, newRuns);
  return {
    ab: newStats.ab - oldStats.ab,
    h: newStats.h - oldStats.h,
    hr: newStats.hr - oldStats.hr,
    bb: newStats.bb - oldStats.bb,
    k: newStats.k - oldStats.k,
    tb: newStats.tb - oldStats.tb,
    r: newStats.r - oldStats.r,
    rbi: newStats.rbi - oldStats.rbi,
  };
}

function getPitcherBoxDiff(oldType, newType, oldRuns, newRuns) {
  const getStats = (type, runs) => {
    let pK = 0, pBB = 0, pH = 0, pHR = 0;
    if (type === "K") pK = 1;
    else if (type === "BB") pBB = 1;
    else if (type === "1B" || type === "2B" || type === "3B") pH = 1;
    else if (type === "HR") { pH = 1; pHR = 1; }
    return { pK, pBB, pH, pHR, er: runs };
  };
  const oldStats = getStats(oldType, oldRuns);
  const newStats = getStats(newType, newRuns);
  return {
    pK: newStats.pK - oldStats.pK,
    pBB: newStats.pBB - oldStats.pBB,
    pH: newStats.pH - oldStats.pH,
    pHR: newStats.pHR - oldStats.pHR,
    er: newStats.er - oldStats.er,
  };
}

// 라이브 경기 렌더링 helper — 결승/포스트시즌/올스타 공용.
//   dialog: 모달 dialog DOM (기존 자식 제거 후 채움)
//   result: simulateGame 결과 객체 (home/away/innings/mainPlayer.events 필요)
//   opts.titleText: 모달 상단 제목 텍스트
//   opts.subtitleText: 시리즈 경기 정보 (선택)
//   opts.onComplete: 라이브 진행 끝나면 확정 박스스코어로 호출.
function playLiveGame(dialog, simulatedResult, opts) {
  ensureWeeklyUiGuards();
  const result = structuredClone(simulatedResult);
  const home = result.home;
  const away = result.away;
  const my = home.team.isPlayerTeam ? home : away;
  const opp = my === home ? away : home;
  const isHome = my === home;
  const opponentColors = opponentUniformColors(opp.team)
    ?? opponentUniformColors(getClubById(opp.team?.clubId))
    ?? opponentUniformColors(findClubByTeamName(opp.team?.name));

  // 1) 제목 + 우측 [스킵] 버튼 & [직접 조작] 토글.
  const titleRow = document.createElement("div");
  titleRow.className = "live-game-header";
  const heading = document.createElement("div");
  heading.className = "live-game-heading";
  const h = document.createElement("h2");
  h.textContent = opts.titleText;
  heading.appendChild(h);
  if (opts.subtitleText) {
    const subtitle = document.createElement("p");
    subtitle.className = "live-game-subtitle";
    subtitle.textContent = opts.subtitleText;
    heading.appendChild(subtitle);
  }
  titleRow.appendChild(heading);

  const rightWrap = document.createElement("div");
  rightWrap.className = "live-game-controls";

  const manualLabel = document.createElement("label");
  manualLabel.style.cssText = "display:inline-flex; align-items:center; gap:4px; font-size:11px; cursor:pointer; user-select:none; color:var(--muted);";
  const manualChk = document.createElement("input");
  manualChk.type = "checkbox";
  manualChk.style.cssText = "margin:0; cursor:pointer;";
  manualChk.checked = state.settings?.manualPlay !== false;
  manualChk.addEventListener("change", () => {
    if (!state.settings) state.settings = {};
    state.settings.manualPlay = manualChk.checked;
    saveSettings();
  });
  const manualSpan = document.createElement("span");
  manualSpan.textContent = t("weekly.manualPlay");
  manualLabel.appendChild(manualChk);
  manualLabel.appendChild(manualSpan);
  rightWrap.appendChild(manualLabel);

  const skipBtn = document.createElement("button");
  skipBtn.type = "button";
  skipBtn.textContent = t("weekly.btnSkipLive");
  skipBtn.style.cssText = "padding:6px 10px; font-size:11px; flex-shrink:0;";
  skipBtn.addEventListener("click", () => {
    finishGame(true);
  });
  rightWrap.appendChild(skipBtn);
  titleRow.appendChild(rightWrap);

  dialog.appendChild(titleRow);

  // 2) 시각화 영역 — 평소 다이아몬드, 메인 캐릭터 타석/등판 시 POV 씬으로 swap
  const fieldWrap = document.createElement("div");
  fieldWrap.style.display = "flex";
  fieldWrap.style.justifyContent = "center";
  fieldWrap.style.alignItems = "center";
  fieldWrap.style.marginBottom = "8px";
  fieldWrap.style.minHeight = "204px";
  let diamondNode = createDiamondSVG();
  fieldWrap.appendChild(diamondNode);
  dialog.appendChild(fieldWrap);

  // 3) 점수판 (양 팀 점수 라이브)
  const scoreBox = document.createElement("div");
  scoreBox.style.display = "flex";
  scoreBox.style.justifyContent = "space-around";
  scoreBox.style.alignItems = "center";
  scoreBox.style.margin = "0 0 10px";
  scoreBox.style.fontVariantNumeric = "tabular-nums";

  const myCol = document.createElement("div");
  myCol.style.textAlign = "center";
  const myName = document.createElement("div");
  myName.style.color = "var(--accent)";
  myName.style.fontSize = "11px";
  myName.style.fontWeight = "700";
  myName.textContent = my.team.name;
  const myScore = document.createElement("div");
  myScore.dataset.live = "myScore";
  myScore.style.fontSize = "28px";
  myScore.style.fontWeight = "800";
  myScore.style.color = "var(--accent)";
  myScore.textContent = "0";
  myCol.appendChild(myName);
  myCol.appendChild(myScore);

  const inningTag = document.createElement("div");
  inningTag.dataset.live = "inning";
  inningTag.style.fontSize = "13px";
  inningTag.style.color = "var(--muted)";
  inningTag.style.fontWeight = "700";
  inningTag.textContent = "—";

  const oppCol = document.createElement("div");
  oppCol.style.textAlign = "center";
  const oppName = document.createElement("div");
  oppName.style.color = "var(--muted)";
  oppName.style.fontSize = "11px";
  oppName.style.fontWeight = "700";
  oppName.textContent = opp.team.name;
  const oppScore = document.createElement("div");
  oppScore.dataset.live = "oppScore";
  oppScore.style.fontSize = "28px";
  oppScore.style.fontWeight = "800";
  oppScore.style.color = "var(--muted)";
  oppScore.textContent = "0";
  oppCol.appendChild(oppName);
  oppCol.appendChild(oppScore);

  scoreBox.appendChild(myCol);
  scoreBox.appendChild(inningTag);
  scoreBox.appendChild(oppCol);
  dialog.appendChild(scoreBox);

  // 4) 라인 스코어 — 1~9이닝 + R
  const lineScore = renderLineScoreTable(my, opp);
  lineScore.dataset.live = "lineScore";
  const lineScoreWrap = document.createElement("div");
  lineScoreWrap.style.overflowX = "auto";
  lineScoreWrap.appendChild(lineScore);
  dialog.appendChild(lineScoreWrap);

  // 5) 메인 캐릭터 이벤트 로그 — 5줄 고정 (그 이상은 스크롤).
  //    line-height 18px × 5줄 + padding(8+8) + border(1+1) = 106px.
  const logBox = document.createElement("div");
  logBox.className = "live-game-log-box";
  logBox.style.background = "var(--panel-2)";
  logBox.style.border = "1px solid var(--border)";
  logBox.style.borderRadius = "6px";
  logBox.style.padding = "8px 10px";
  logBox.style.height = "108px";
  logBox.style.overflowY = "auto";
  logBox.style.fontSize = "11px";
  logBox.style.lineHeight = "18px";
  logBox.style.margin = "8px 0";
  const { bat, pitch } = gameParticipation(state.player, my.team, null, result);
  const statusKey = bat === "starter" || (bat === "none" && pitch === "starter") ? "finalRoleStarting"
    : bat === "bench" ? "finalRoleBench"
    : pitch === "relief" ? "finalRolePitching"
    : "finalRoleAbsent";
  const introRow = document.createElement("div");
  introRow.dataset.liveIntro = "1";
  introRow.className = "muted small";
  const status = bat === "bench" && pitch !== "none"
    ? `${t("weekly.finalRoleBench")} · ${t("weekly.finalRolePitching")}`
    : t("weekly." + statusKey);
  introRow.textContent = t("weekly.liveGameIntro", {
    my: my.team.name, opp: opp.team.name, name: state.player.name, status,
  });
  logBox.appendChild(introRow);
  dialog.appendChild(logBox);

  // 6) 라이브 컨트롤 — 일시정지 + 배속. tickSpeed 토글로 라이브 속도도 동기화됨.
  const ctrlRow = document.createElement("div");
  ctrlRow.style.display = "flex";
  ctrlRow.style.gap = "4px";
  ctrlRow.style.justifyContent = "center";
  ctrlRow.style.alignItems = "center";
  ctrlRow.style.margin = "0 0 8px";
  const pauseState = { paused: false };
  const pauseBtn = document.createElement("button");
  pauseBtn.textContent = pauseState.paused ? t("weekly.btnPlay") : t("weekly.btnPause");
  pauseBtn.style.padding = "4px 12px";
  pauseBtn.style.fontSize = "12px";
  pauseBtn.style.fontWeight = "700";
  pauseBtn.style.minWidth = "60px";
  pauseBtn.addEventListener("click", e => {
    e.preventDefault();
    pauseState.paused = !pauseState.paused;
    pauseBtn.textContent = pauseState.paused ? t("weekly.btnPlay") : t("weekly.btnPause");
  });
  ctrlRow.appendChild(pauseBtn);
  for (const sp of [{lbl: "0.5x", ms: 1000}, {lbl: "1x", ms: 500}, {lbl: "2x", ms: 250}, {lbl: "4x", ms: 125}]) {
    const b = document.createElement("button");
    b.textContent = sp.lbl;
    b.style.padding = "4px 8px";
    b.style.fontSize = "12px";
    b.style.minWidth = "0";
    if (state.tickSpeed === sp.ms) b.classList.add("primary");
    b.addEventListener("click", e => {
      e.preventDefault();
      state.tickSpeed = sp.ms;
      saveGame();
      // 다른 속도 버튼 primary 클래스 갱신
      for (const c of ctrlRow.children) if (c !== pauseBtn) c.classList.remove("primary");
      b.classList.add("primary");
    });
    ctrlRow.appendChild(b);
  }
  dialog.appendChild(ctrlRow);

  // 라이브 진행: half-inning 단위 async 루프.
  //   - 그 half에 메인 이벤트가 있으면 POV 씬으로 swap → 각 이벤트마다 1.6s 시각화 + 텍스트 로그
  //   - 메인 이벤트 없으면 다이아몬드 그대로, 점수만 빠르게 갱신
  //   - 득점한 half는 다이아몬드 홈베이스 펄스
  //
  // 옛 세이브 호환: 캐시된 옛 simulator 결과는 innings 가 없을 수 있음 → fallback 빈 배열.
  const myInns = (isHome ? home.innings : away.innings) ?? [];
  const oppInns = (isHome ? away.innings : home.innings) ?? [];
  const totalInnings = Math.max(myInns.length, oppInns.length, 9);
  const allEvents = result.mainPlayer?.events ?? [];

  let myRun = 0, oppRun = 0;
  let cancelled = false;
  let cancelPending = null;
  let activeScene = null;
  const scoreTimers = new Map();
  const backdrop = dialog.parentElement;
  const onClose = () => finishGame(false);
  backdrop.addEventListener("nir:modal-close", onClose, { once: true });

  function finishGame(complete) {
    if (cancelled) return;
    cancelled = true;
    backdrop.removeEventListener("nir:modal-close", onClose);
    cancelPending?.();
    cancelPending = null;
    for (const timer of scoreTimers.values()) clearTimeout(timer);
    scoreTimers.clear();
    if (activeScene) {
      const prepButton = activeScene.el.querySelector(".pov-prep-overlay button");
      activeScene.destroy();
      activeScene.el.remove();
      // Resolve the preparation prompt after detaching its scene.
      prepButton?.click();
      activeScene = null;
    }
    if (!complete || !dialog.isConnected) return;
    const { home, away } = result;
    result.winner = home.score === away.score ? null : (home.score > away.score ? home.team.name : away.team.name);
    opts.onComplete?.(result);
  }

  function highlight(el) {
    clearTimeout(scoreTimers.get(el));
    el.style.transition = "transform 200ms";
    el.style.transform = "scale(1.2)";
    scoreTimers.set(el, setTimeout(() => {
      el.style.transform = "scale(1)";
      scoreTimers.delete(el);
    }, 200));
  }

  // 메인 이벤트의 half 분류:
  //   role=batter → 자기팀 공격 = isHome ? "bottom" : "top"
  //   role=pitcher → 자기팀 수비 = isHome ? "top" : "bottom"
  function eventHalf(ev) {
    if (ev.type === "PIT_CHANGE") {
      // sideIsPlayer=true: 메인측 마운드 교체 = 메인이 수비하는 half
      // sideIsPlayer=false: 상대 마운드 교체 = 메인이 공격하는 half
      return ev.sideIsPlayer ? (isHome ? "top" : "bottom") : (isHome ? "bottom" : "top");
    }
    if (ev.type === "PH" || ev.type === "PR") {
      // 대타/대주자는 공격 측 액션 — sideIsPlayer=true 면 메인이 공격하는 half
      return ev.sideIsPlayer ? (isHome ? "bottom" : "top") : (isHome ? "top" : "bottom");
    }
    if (ev.role === "batter") return isHome ? "bottom" : "top";
    return isHome ? "top" : "bottom";
  }
  function eventsForHalf(inning, half) {
    return allEvents.filter(ev => ev.inning === inning + 1 && eventHalf(ev) === half);
  }
  function runsForHalf(inning, half) {
    // half="top" = 원정팀 득점, half="bottom" = 홈팀 득점
    const isMyHalf = (half === "top") === !isHome;
    const arr = isMyHalf ? myInns : oppInns;
    return arr[inning] ?? 0;
  }
  function applyRuns(inning, half) {
    const runs = runsForHalf(inning, half);
    const isMyHalf = (half === "top") === !isHome;
    if (isMyHalf) {
      myRun += runs;
      myScore.textContent = String(myRun);
      highlight(myScore);
    } else {
      oppRun += runs;
      oppScore.textContent = String(oppRun);
      highlight(oppScore);
    }
    updateLineScoreCell(lineScore, isMyHalf ? "my" : "opp", inning, runs);
    if (runs > 0) pulseDiamondHome(diamondNode);
  }
  // 메인 PA 한 건이 만든 점수를 즉시 반영. half 끝 일괄 반영분에서는 빼서 중복 방지.
  function addInstantRuns(half, n) {
    if (!n) return;
    const isMyHalf = (half === "top") === !isHome;
    if (isMyHalf) {
      myRun += n;
      myScore.textContent = String(myRun);
      highlight(myScore);
    } else {
      oppRun += n;
      oppScore.textContent = String(oppRun);
      highlight(oppScore);
    }
    if (diamondNode) pulseDiamondHome(diamondNode);
  }
  function swapField(node) {
    while (fieldWrap.firstChild) fieldWrap.removeChild(fieldWrap.firstChild);
    fieldWrap.appendChild(node);
    diamondNode = node;
  }
  function appendEventLog(ev) {
    // 효과음은 POV playPitch(finalAnim playResultSfx) 에서 투구·컨택 타이밍에 맞춰 재생 — 여기선 중복 방지로 제거.
    const row = document.createElement("div");
    if (ev.type === "PIT_CHANGE") {
      const fromC = ev.fromIsMain ? "var(--accent-2)" : "inherit";
      const toC = ev.toIsMain ? "var(--accent-2)" : "inherit";
      row.innerHTML = `<span style="color:var(--muted); font-weight:700">[${ev.inning}] ${t("event.PIT_CHANGE")}</span> ${t("event.pitOut")} <span style="color:${fromC}">${ev.from}</span> / ${t("event.pitIn")} <span style="color:${toC}">${ev.to}</span>`;
    } else if (ev.type === "PH" || ev.type === "PR") {
      const arrow = ev.from ? `${ev.from} → ` : "";
      row.innerHTML = `<span style="color:var(--muted); font-weight:700">[${ev.inning}] ${t("event." + ev.type)}</span> ${arrow}<span style="color:${ev.toIsMain ? "var(--accent)" : "inherit"}">${ev.to}</span>`;
    } else if (ev.type === "COLD_GAME") {
      row.innerHTML = `<span style="color:var(--accent); font-weight:700">[${ev.inning}] ${t("event.COLD_GAME")}</span>`;
    } else {
      const roleColor = ev.role === "batter" ? "var(--accent)" : "var(--accent-2)";
      const roleLbl = ev.role === "batter" ? t("weekly.batLabel") : t("weekly.pitLabel");
      const runSuffix = (ev.runsScored ?? 0) > 0 ? ` <span style="color:var(--good); font-weight:700">+${ev.runsScored}</span>` : "";
      // 구종 표시 (Phase 2) — 타석/투구 결과에 어떤 구종이 사용됐는지.
      const pitchSuffix = ev.pitchType
        ? ` <span class="muted small" style="opacity:0.7">[${t("pitch." + ev.pitchType)}]</span>`
        : "";
      row.innerHTML = `<span style="color:${roleColor}; font-weight:700">[${ev.inning}] ${roleLbl}</span> ${t("event." + ev.type)}${pitchSuffix}${runSuffix}`;
    }
    logBox.appendChild(row);
    logBox.scrollTop = logBox.scrollHeight;
  }
  // 이닝/공수 전환 시 시각적 구분선 — 로그가 비어있을 때(첫 half) 는 생략.
  // 직전 줄이 이미 구분선이면 중복 방지 (이벤트 없는 half 가 연속되면 -------- 가 겹침).
  function appendDivider() {
    if (!logBox.firstChild) return;
    if (logBox.lastElementChild?.dataset.divider) return;
    const row = document.createElement("div");
    row.dataset.divider = "1";
    row.style.color = "var(--muted)";
    row.style.opacity = "0.5";
    row.style.letterSpacing = "1px";
    row.textContent = "-----------------------";
    logBox.appendChild(row);
    logBox.scrollTop = logBox.scrollHeight;
  }
  // 결승 모달 딜레이를 state.tickSpeed (1x=500ms) 에 비례. 4x면 모달도 0.25배 속도.
  function waitMs(ms) {
    const total = ms * ((state.tickSpeed ?? 500) / 500);
    return new Promise(resolve => {
      let elapsed = 0;
      let timer;
      const finish = () => {
        clearTimeout(timer);
        cancelPending = null;
        resolve();
      };
      cancelPending = finish;
      function step() {
        if (elapsed >= total) return finish();
        if (pauseState.paused) {
          timer = setTimeout(step, 50);
          return;
        }
        const delta = Math.min(50, total - elapsed);
        elapsed += delta;
        timer = setTimeout(step, delta);
      }
      step();
    });
  }

  function playPitchCancellable(scene, event) {
    return new Promise((resolve, reject) => {
      const cancel = () => resolve();
      cancelPending = cancel;
      scene.playPitch(event).then(() => {
        if (cancelPending === cancel) cancelPending = null;
        resolve();
      }, reject);
    });
  }

  async function playHalf(inning, half) {
    if (cancelled) return;
    appendDivider();
    const isKo = getLocale() === "ko";
    inningTag.textContent = isKo
      ? `${inning + 1}${half === "top" ? "회초" : "회말"}`
      : `${half === "top" ? "Top" : "Bot"} ${inning + 1}`;
    const evs = eventsForHalf(inning, half);
    // 이 half 의 메인 이벤트들이 만든 점수의 합 — half 끝 일괄 반영분에서 빼야 함.
    let mainRunsThisHalf = 0;
    if (evs.length > 0) {
      // role 별 mode (한 half 내에선 동일 role 로 통일됨)
      const mainEvs = evs.filter(e => e.role === "batter" || e.role === "pitcher");
      const mode = mainEvs[0]?.role === "batter" ? "bat" : "pit";
      const scene = createPOVScene(mode, { opponentColors });
      activeScene = scene;
      swapField(scene.el);
      const mp = result.mainPlayer;
      for (const ev of evs) {
        if (cancelled) return;
        if (isLogOnlyLiveEvent(ev)) {
          // 투수 교체 / 콜드게임 / 도루·도루실패 — 로그만, 시각화 X.
          // 도루(SB/CS)는 role "batter" 지만 타석이 아니므로 직접 승부를 열면 타석 없이 안타가 늘어난다.
          appendEventLog(ev);
          await waitMs(360);
          continue;
        }
        const originalType = ev.type;
        const originalRuns = ev.runsScored ?? 0;

        const playedEvent = { ...ev };
        await playPitchCancellable(scene, playedEvent);
        if (cancelled) return;
        Object.assign(ev, playedEvent);
        appendEventLog(ev);

        const newType = ev.type;
        const newRuns = ev.runsScored ?? 0;
        const diff = newRuns - originalRuns;

        if (diff !== 0) {
          const isMyHalf = (half === "top") === !isHome;
          const targetEntry = isMyHalf ? my : opp;
          targetEntry.score = (targetEntry.score ?? 0) + diff;
          if (targetEntry.innings) {
            targetEntry.innings[inning] = (targetEntry.innings[inning] ?? 0) + diff;
          }
        }

        // 메인 캐릭터 박스스코어 업데이트
        if (mp) {
          if (ev.role === "batter" && mp.batterBox) {
            const bDiff = getBatterBoxDiff(originalType, newType, originalRuns, newRuns);
            mp.batterBox.ab = (mp.batterBox.ab ?? 0) + bDiff.ab;
            mp.batterBox.h = (mp.batterBox.h ?? 0) + bDiff.h;
            mp.batterBox.hr = (mp.batterBox.hr ?? 0) + bDiff.hr;
            mp.batterBox.bb = (mp.batterBox.bb ?? 0) + bDiff.bb;
            mp.batterBox.k = (mp.batterBox.k ?? 0) + bDiff.k;
            mp.batterBox.tb = (mp.batterBox.tb ?? 0) + bDiff.tb;
            mp.batterBox.r = (mp.batterBox.r ?? 0) + bDiff.r;
            mp.batterBox.rbi = (mp.batterBox.rbi ?? 0) + bDiff.rbi;
          } else if (ev.role === "pitcher" && mp.pitcherBox) {
            const pDiff = getPitcherBoxDiff(originalType, newType, originalRuns, newRuns);
            mp.pitcherBox.pK = (mp.pitcherBox.pK ?? 0) + pDiff.pK;
            mp.pitcherBox.pBB = (mp.pitcherBox.pBB ?? 0) + pDiff.pBB;
            mp.pitcherBox.pH = (mp.pitcherBox.pH ?? 0) + pDiff.pH;
            mp.pitcherBox.pHR = (mp.pitcherBox.pHR ?? 0) + pDiff.pHR;
            mp.pitcherBox.er = (mp.pitcherBox.er ?? 0) + pDiff.er;
          }
        }

        // 메인 PA 의 점수 즉시 반영
        if (newRuns > 0) {
          mainRunsThisHalf += newRuns;
          addInstantRuns(half, newRuns);
          updateLineScoreCellAdd(lineScore, ((half === "top") === !isHome) ? "my" : "opp", inning, newRuns);
        }
        await waitMs(180);
      }
      if (cancelled) return;
      scene.destroy();
      activeScene = null;
      swapField(createDiamondSVG());
      // 이 half 의 마지막 메인 batter 결과로 다이아몬드 베이스 표시 + 탑뷰 타구 궤적 (Phase 2).
      const lastBat = [...evs].reverse().find(e => e.role === "batter");
      if (lastBat) {
        animateBallTrajectory(diamondNode, lastBat.type);
        updateDiamondBases(diamondNode, basesAfterMainPA(lastBat.type));
        // 궤적 + 베이스 표시를 잠시 보여줌 (다음 half 의 새 다이아몬드로 자동 리셋).
        await waitMs(700);
      }
    } else {
      await waitMs(360);
    }
    if (cancelled) return;
    // half 끝 — NPC 가 만든 잔여 점수만 반영 (메인 PA 점수는 위에서 이미 반영).
    const totalHalfRuns = runsForHalf(inning, half);
    const remaining = Math.max(0, totalHalfRuns - mainRunsThisHalf);
    if (remaining > 0) addInstantRuns(half, remaining);
    // 라인 스코어는 항상 최종 점수로 동기화 (이미 메인 반영분은 increment 됐으니 전체 - 메인 만큼 추가)
    if (remaining > 0) {
      updateLineScoreCellAdd(lineScore, ((half === "top") === !isHome) ? "my" : "opp", inning, remaining);
    } else if (totalHalfRuns === 0 && mainRunsThisHalf === 0) {
      updateLineScoreCell(lineScore, ((half === "top") === !isHome) ? "my" : "opp", inning, 0);
    }
    await waitMs(280);
  }

  // 라이브 타석이 점수를 바꾸면 미리 굴린 이닝 수와 실제 승부가 어긋난다
  // (예: 0:0 연장 예정 경기에서 9회 홈런 → 1:0인데 연장 진행). 9회 이후 리드가 생기면 그 자리에서 끝내고
  // 남은 이닝 득점은 버린 채 표시 점수로 확정한다.
  const homeRunsLive = () => (isHome ? myRun : oppRun);
  const awayRunsLive = () => (isHome ? oppRun : myRun);
  function endEarly(inningIdx, bottomPlayed) {
    for (const entry of [home, away]) {
      if (!Array.isArray(entry.innings)) continue;
      entry.innings.length = Math.min(entry.innings.length, inningIdx + 1);
    }
    if (!bottomPlayed && Array.isArray(home.innings)) home.innings[inningIdx] = null;
    home.score = homeRunsLive();
    away.score = awayRunsLive();
  }

  (async function runGame() {
    for (let i = 0; i < totalInnings; i++) {
      if (cancelled) break;
      if (i >= 9) addLineScoreInning(lineScore, i);
      await playHalf(i, "top");
      if (cancelled) break;
      if (i >= 8 && i < totalInnings - 1 && homeRunsLive() > awayRunsLive()) {
        endEarly(i, false);
        break;
      }
      const skipBottom = i === totalInnings - 1 && (myInns[i] === null || oppInns[i] === null);
      if (!skipBottom) {
        await playHalf(i, "bottom");
      }
      if (cancelled) break;
      if (i >= 8 && i < totalInnings - 1 && homeRunsLive() !== awayRunsLive()) {
        endEarly(i, true);
        break;
      }
      // 콜드게임 이벤트가 있으면 그 이닝 마지막 후 게임 종료
      const cold = allEvents.find(e => e.type === "COLD_GAME" && e.inning === i + 1);
      if (cold) {
        appendEventLog(cold);
        break;
      }
    }
    finishGame(true);
  })().catch(error => {
    finishGame(false);
    console.error("Live game playback failed", error);
  });
}

// 다이아몬드 SVG — 카이로소프트 16-bit 픽셀 야구장 뷰포트
function createDiamondSVG() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "kairo-match-diamond");
  svg.setAttribute("width", "260");
  svg.setAttribute("height", "146");
  svg.setAttribute("viewBox", "-39 0 178 100");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.setAttribute("style", "overflow:hidden; border:3px solid #4a3321; border-radius:8px; box-shadow:0 3px 0 #4a3321; background:#4ca842; image-rendering:pixelated;");
  svg.innerHTML = `
    <image href="assets/img/field-stadium.webp" x="-39" y="0" width="178" height="100" preserveAspectRatio="none" />
    <polygon points="50,36 74,60 50,84 26,60" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="1.2" stroke-dasharray="2 2"/>
    <rect data-base="1" x="71" y="57" width="6" height="6" transform="rotate(45 74 60)" fill="#fff9ea" stroke="#4a3321" stroke-width="1.2" />
    <rect data-base="2" x="47" y="33" width="6" height="6" transform="rotate(45 50 36)" fill="#fff9ea" stroke="#4a3321" stroke-width="1.2" />
    <rect data-base="3" x="23" y="57" width="6" height="6" transform="rotate(45 26 60)" fill="#fff9ea" stroke="#4a3321" stroke-width="1.2" />
    <rect x="47.5" y="81.5" width="5" height="5" transform="rotate(45 50 84)" fill="#ffffff" stroke="#4a3321" stroke-width="1.2" />
    <circle cx="50" cy="60" r="2.2" fill="#1e6bd6" stroke="#2b1b12" stroke-width="0.9" />
    <circle cx="50" cy="88" r="2.4" fill="#d63b3b" stroke="#2b1b12" stroke-width="0.9" />
    <circle data-ball cx="50" cy="84" r="3" fill="#ffe14a" stroke="#2b1b12" stroke-width="0.9" opacity="0" />
  `;
  return svg;
}

// 다이아몬드에 메인 출루 위치 표시 — bases: [b1, b2, b3] boolean.
function updateDiamondBases(svg, bases) {
  if (!svg) return;
  for (let i = 0; i < 3; i++) {
    const base = svg.querySelector(`[data-base="${i + 1}"]`);
    if (!base) continue;
    if (bases[i]) {
      base.setAttribute("fill", "#ffe259");
      base.setAttribute("stroke", "#d93838");
      base.setAttribute("stroke-width", "1.8");
    } else {
      base.setAttribute("fill", "#fff9ea");
      base.setAttribute("stroke", "#4a3321");
      base.setAttribute("stroke-width", "1.2");
    }
  }
}

// 메인 PA 결과 type → 메인의 베이스 위치. 부정확 단순화 (NPC 주자 추적 X).
function basesAfterMainPA(type) {
  if (type === "BB" || type === "HBP" || type === "1B" || type === "E") return [true, false, false];
  if (type === "2B") return [false, true, false];
  if (type === "3B") return [false, false, true];
  // HR / OUT / K / DP / SF — 베이스 비움
  return [false, false, false];
}

// 결과 type 별 타구 궤적 — 다이아몬드 viewBox 100×100 기준. cubic bezier 4 점.
// 좌/우 무작위 (lr ∈ {-1, 1}). 홈베이스(50,88) 에서 출발.
function trajectoryForType(type) {
  const home = [50, 88];
  const lr = Math.random() < 0.5 ? -1 : 1;
  const m = (dx, y) => [50 + dx * lr, y];
  switch (type) {
    case "1B":  return [home, m(18, 65), m(28, 50), m(35, 42)];   // 외야 얕은
    case "2B":  return [home, m(25, 55), m(35, 35), m(42, 22)];   // 중간
    case "3B":  return [home, m(28, 48), m(40, 22), m(46, 8)];    // 깊은
    case "HR":  return [home, m(28, 40), m(50, 8),  m(62, -8)];   // 담장 너머
    case "E":   return [home, m(10, 75), m(15, 65), m(20, 60)];   // 내야 짧음
    case "DP":  return [home, m(12, 78), m(18, 72), m(22, 68)];
    case "SF":  return [home, m(15, 55), m(20, 35), m(25, 25)];   // 얕은 외야 (희생타)
    case "OUT": return [home, m(15, 70), m(20, 55), m(22, 50)];   // 평범 아웃
    case "K":
    case "BB":
    case "HBP": return null;                                       // 타구 없음
    default:    return null;
  }
}

// 다이아몬드 위에서 결과 type 의 타구 궤적 애니메이션. ~700ms.
function animateBallTrajectory(svg, type) {
  if (!svg) return;
  const ball = svg.querySelector("[data-ball]");
  if (!ball) return;
  const traj = trajectoryForType(type);
  if (!traj) {
    ball.setAttribute("opacity", "0");
    return;
  }
  const [P0, P1, P2, P3] = traj;
  ball.setAttribute("opacity", "1");
  ball.setAttribute("cx", P0[0]);
  ball.setAttribute("cy", P0[1]);

  const duration = 700;
  let elapsed = 0;
  let lastNow = performance.now();

  function frame(now) {
    if (!svg.isConnected) return;
    const dt = document.hidden ? 0 : Math.min(Math.max(now - lastNow, 0), 50);
    lastNow = now;
    elapsed += dt;
    const t = Math.min(1, elapsed / duration);
    const u = 1 - t;
    const x = u*u*u * P0[0] + 3*u*u*t * P1[0] + 3*u*t*t * P2[0] + t*t*t * P3[0];
    const y = u*u*u * P0[1] + 3*u*u*t * P1[1] + 3*u*t*t * P2[1] + t*t*t * P3[1];
    ball.setAttribute("cx", x.toFixed(2));
    ball.setAttribute("cy", y.toFixed(2));
    if (t < 1) requestAnimationFrame(frame);
    else if (type === "HR") {
      // 담장 너머 — 페이드아웃
      ball.setAttribute("opacity", "0.4");
    }
  }
  requestAnimationFrame(frame);
}

// 라인 스코어 테이블 — 정규 9칸 + 연장 칸 동적 추가 + R
function renderLineScoreTable(my, opp) {
  const table = document.createElement("table");
  table.className = "live-line-score";

  const headRow = document.createElement("tr");
  const runHeader = document.createElement("th");
  runHeader.textContent = "R";
  headRow.append(document.createElement("th"), runHeader);
  const thead = document.createElement("thead");
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  for (const side of ["opp", "my"]) {  // 원정 위, 홈 아래 — UI 단순화: opp 먼저
    const tr = document.createElement("tr");
    tr.dataset.side = side;
    const team = document.createElement("td");
    team.textContent = truncate((side === "my" ? my : opp).team.name, 10);
    const runs = document.createElement("td");
    runs.dataset.cell = `${side}-R`;
    runs.textContent = "0";
    tr.append(team, runs);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  for (let i = 0; i < 9; i++) addLineScoreInning(table, i);
  return table;
}

function addLineScoreInning(table, inning) {
  const [head, ...teams] = table.rows;
  const label = document.createElement("th");
  label.textContent = String(inning + 1);
  if (inning >= 9) label.style.color = "var(--accent-2)";
  head.insertBefore(label, head.lastElementChild);
  for (const row of teams) {
    const cell = document.createElement("td");
    cell.dataset.cell = `${row.dataset.side}-${inning}`;
    cell.textContent = "-";
    row.insertBefore(cell, row.lastElementChild);
  }
}

function updateLineScoreCell(table, side, inningIdx, runs) {
  const cell = table.querySelector(`[data-cell='${side}-${inningIdx}']`);
  if (cell) {
    cell.textContent = String(runs);
    if (runs > 0) cell.style.color = "var(--text)";
  }
  // R 누적
  const rCell = table.querySelector(`[data-cell='${side}-R']`);
  if (rCell) rCell.textContent = String((+rCell.textContent || 0) + runs);
}

// 라인 스코어 칸에 +N 만 누적 — 실시간 메인 PA 점수 반영용.
function updateLineScoreCellAdd(table, side, inningIdx, runs) {
  const cell = table.querySelector(`[data-cell='${side}-${inningIdx}']`);
  if (cell) {
    const cur = cell.textContent === "-" || cell.textContent === "" ? 0 : (+cell.textContent || 0);
    cell.textContent = String(cur + runs);
    if (cur + runs > 0) cell.style.color = "var(--text)";
  }
  const rCell = table.querySelector(`[data-cell='${side}-R']`);
  if (rCell) rCell.textContent = String((+rCell.textContent || 0) + runs);
}

function truncate(s, n) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

// phase 3 — 결과 + 보너스
function buildFinalResult(dialog, final, onClose) {
  const result = final.result;
  const home = result.home;
  const away = result.away;
  const my = home.team.isPlayerTeam ? home : away;
  const opp = my === home ? away : home;
  const won = result.winner === my.team.name;
  const color = won ? "var(--good)" : "var(--accent-2)";

  const h = document.createElement("h2");
  h.style.color = color;
  h.textContent = t(won ? "weekly.finalChampion" : "weekly.finalRunner", {
    tournament: t("tournament." + final.tournamentKey),
  });
  dialog.appendChild(h);

  if (won) dialog.appendChild(eventCut("eventChampion"));   // 우승 컷

  // 점수
  const score = document.createElement("div");
  score.style.fontSize = "20px";
  score.style.fontWeight = "800";
  score.style.textAlign = "center";
  score.style.margin = "8px 0 12px";
  score.style.fontVariantNumeric = "tabular-nums";
  score.textContent = t("weekly.finalScore", { my: my.score, opp: opp.score });
  dialog.appendChild(score);

  // 메인 캐릭터 박스 스코어
  const mp = result.mainPlayer;
  if (mp?.batterBox?.pa > 0) {
    const b = mp.batterBox;
    const line = document.createElement("div");
    line.className = "muted small";
    line.style.marginBottom = "4px";
    line.innerHTML = `<span style="color:var(--accent)">${t("weekly.batLabel")}</span> ${t("weekly.batterRecap", { pa: b.pa, h: b.h, hr: b.hr, k: b.k })}`;
    dialog.appendChild(line);
    if ((b.hbp ?? 0) + (b.sb ?? 0) + (b.sf ?? 0) + (b.dp ?? 0) > 0) {
      const extra = document.createElement("div");
      extra.className = "muted small";
      extra.style.marginBottom = "4px";
      extra.style.fontSize = "11px";
      extra.style.opacity = "0.75";
      extra.textContent = t("weekly.batterRecapExtra", {
        hbp: b.hbp ?? 0, sb: b.sb ?? 0, sf: b.sf ?? 0, dp: b.dp ?? 0,
      });
      dialog.appendChild(extra);
    }
  }
  if (mp?.pitcherBox) {
    const p = mp.pitcherBox;
    const line = document.createElement("div");
    line.className = "muted small";
    line.style.marginBottom = "10px";
    line.innerHTML = `<span style="color:var(--accent-2)">${t("weekly.pitLabel")}</span> ${t("weekly.pitcherRecap", { er: p.er ?? 0, k: p.pK ?? 0, bb: p.pBB ?? 0, h: p.pH ?? 0 })}`;
    dialog.appendChild(line);
  }

  // 보상 — applyFinalReward 가 changes 반환하므로 미리 적용 (단, onClose 안에서도 적용. 충돌 피하려 여기선 미적용)
  // → onClose 클릭 시점에 한 번만 적용. 미리보기 없이 단순 표시.
  const rewardHint = document.createElement("div");
  rewardHint.className = "muted small";
  rewardHint.style.fontSize = "11px";
  rewardHint.style.marginBottom = "10px";
  rewardHint.textContent = won ? t("weekly.rewardChampion") : t("weekly.rewardRunner");
  dialog.appendChild(rewardHint);

  const btn = document.createElement("button");
  btn.className = "primary";
  btn.textContent = t("weekly.btnAcceptReward");
  btn.style.width = "100%";
  btn.style.padding = "12px";
  btn.style.fontWeight = "700";
  btn.addEventListener("click", e => { e.preventDefault(); onClose(); });
  dialog.appendChild(btn);
}

// 평일 carousel 슬라이드 인덱스 (module-level, 재렌더 사이 유지)
let weeklyCarouselIdx = 0;

// 게임 진입 시 carousel 을 항상 첫 슬라이드로 리셋
export function resetWeeklyCarousel() {
  weeklyCarouselIdx = 0;
  seasonEndCarouselIdx = 0;
}

function renderWeeklyCarousel(route, initPlayer, initLeague, initSeason) {
  let curPlayer = initPlayer;
  let curLeague = initLeague;
  let curSeason = initSeason;

  const slides = [
    {
      key: "train",
      tabLabel: t("v2.dockTrain"),
      icon: "drill_batting",
      title: t("weekly.trainingDirectionTitle"),
      render: () => renderTrainingDirectionBody(route),
    },
    {
      key: "stats",
      tabLabel: t("v2.dockStats"),
      icon: "trait_badge_blue",
      title: t("weekly.statsTitle"),
      render: () => renderAttributesBody(curPlayer),
    },
    {
      key: "record",
      tabLabel: t("v2.dockRecord"),
      icon: "honor_retired_plaque",
      title: t("weekly.seasonStatsTitle"),
      render: () => renderSeasonBody(curPlayer),
    },
    {
      key: "games",
      tabLabel: t("v2.dockGames"),
      icon: "drill_fielding",
      title: t("weekly.lastWeekTitle"),
      render: () => renderLastWeekBody(curSeason.weekResults ?? []),
    },
    {
      key: "rank",
      tabLabel: t("v2.dockRank"),
      icon: "trait_badge_gold",
      title: t("weekly.standingsTitle"),
      render: () => renderStandingsBody(curLeague),
    },
  ];
  if (weeklyCarouselIdx >= slides.length) weeklyCarouselIdx = 0;

  const panel = document.createElement("section");
  panel.className = "panel kairo-dock-panel";
  panel.dataset.keep = "weekly-carousel";
  panel.dataset.tutorialTarget = "training-dock";
  panel.style.padding = "10px";

  const tabBar = document.createElement("div");
  tabBar.className = "kairo-dock-tabs";
  tabBar.setAttribute("role", "tablist");
  tabBar.setAttribute("aria-label", t("weekly.trainingDirectionTitle"));

  const hintLine = document.createElement("div");
  hintLine.className = "kairo-active-preset-hint";

  const content = document.createElement("div");
  content.className = "kairo-dock-content";

  let lastTrainSig = "";
  function getTrainStateSig() {
    const inj = state.player?.injury ? `${state.player.injury.severity}:${state.player.injury.weeksLeft}` : "none";
    const camp = (state.season && !state.season.finished && !state.season.adCampUsed && state.player && !state.player.injury) ? "1" : "0";
    const hints = Array.isArray(state.season?.weeklyHints)
      ? state.season.weeklyHints.map((h) => `${h.presetKey}:${h.claimedThisWeek ? 1 : 0}`).join(",")
      : "";
    return `${inj}|${camp}|${hints}`;
  }

  const buttons = [];
  slides.forEach((s, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "kairo-dock-tab";
    btn.setAttribute("role", "tab");
    btn.dataset.weeklyTab = s.key;
    btn.setAttribute("aria-selected", String(idx === weeklyCarouselIdx));

    const ico = document.createElement("img");
    ico.className = "pixel-canvas";
    ico.width = 22;
    ico.height = 22;
    ico.alt = "";
    ico.src = getIconAsset(s.icon);
    btn.appendChild(ico);

    const lbl = document.createElement("span");
    lbl.textContent = s.tabLabel;
    btn.appendChild(lbl);

    btn.addEventListener("click", () => {
      weeklyCarouselIdx = idx;
      update(false);
    });
    tabBar.appendChild(btn);
    buttons.push(btn);
  });

  function update(fromTick = false) {
    const i = weeklyCarouselIdx;
    buttons.forEach((b, bi) => b.setAttribute("aria-selected", String(bi === i)));
    const curSlide = slides[i];
    if (curSlide.key === "train" && state.autoMode) {
      hintLine.textContent = `${t("preset." + state.autoMode + ".label")} · ${t("preset." + state.autoMode + ".desc")}`;
    } else {
      hintLine.textContent = curSlide.title;
    }
    // 4배속 tick 중 훈련 탭이 열려 있을 때 부상/캠프 상태 변화가 없으면
    // 프리셋 버튼 DOM을 파괴하지 않고 is-active 클래스만 갱신해 클릭 유실 방지.
    if (fromTick && curSlide.key === "train") {
      const sig = getTrainStateSig();
      const presetGrid = content.querySelector(".kairo-preset-grid");
      if (presetGrid && sig === lastTrainSig) {
        for (const card of presetGrid.querySelectorAll("[data-preset-key]")) {
          card.classList.toggle("is-active", card.dataset.presetKey === state.autoMode);
        }
        return;
      }
    }
    content.innerHTML = "";
    content.appendChild(curSlide.render());
    if (curSlide.key === "train") {
      lastTrainSig = getTrainStateSig();
    }
  }

  panel._refreshFromTick = (nextPlayer, nextLeague, nextSeason) => {
    curPlayer = nextPlayer;
    curLeague = nextLeague;
    curSeason = nextSeason;
    update(true);
  };

  panel.appendChild(tabBar);
  panel.appendChild(hintLine);
  panel.appendChild(content);
  update(false);
  return panel;
}

// ─── Direct Tabbed Panel 헬퍼 (시즌 결산용) ───────────────────────
// slides: [{ title, render: () => Element }]
// idxRef: { get, set } — 외부 보존 (module-level 또는 state)
function renderCarousel(slides, idxRef) {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "12px";

  const tabRow = document.createElement("div");
  tabRow.style.cssText = "display:flex; flex-wrap:wrap; gap:4px; margin-bottom:10px;";

  const content = document.createElement("div");
  const btns = [];

  slides.forEach((s, idx) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = s.title;
    b.style.cssText = "flex:1 1 auto; padding:5px 7px; font-size:11px; min-width:0;";
    b.addEventListener("click", () => {
      idxRef.set(idx);
      update();
    });
    tabRow.appendChild(b);
    btns.push(b);
  });

  function update() {
    const i = idxRef.get();
    btns.forEach((b, bi) => b.classList.toggle("primary", bi === i));
    content.innerHTML = "";
    content.appendChild(slides[i].render());
  }

  panel.appendChild(tabRow);
  panel.appendChild(content);
  update();
  return panel;
}

// 합쳐진 "주차 일정" 패널 — 제목 + 대회 inline + 요일 스트립.
// 일시정지/배속은 상단 ⚙ 설정 모달로 분리됨 (settingsModal.js).
// dataset.keep="schedule" 로 마킹해서 tick 자동 호출 시 element 자체를 보존(클릭 미스 방지).
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

function renderSchedulePanel(route) {
  const isKo = getLocale() === "ko";
  const player = state.player;
  const panel = document.createElement("section");
  panel.className = "panel schedule-panel";
  panel.dataset.keep = "schedule";

  // 제목 옆 배지는 진행 중인 대회를 표시한다.
  const topLine = document.createElement("div");
  topLine.className = "schedule-heading";

  const heading = document.createElement("div");
  heading.className = "schedule-title-group";

  const h = document.createElement("h2");
  h.dataset.tb = "title";
  h.textContent = t("weekly.scheduleTitle", { week: state.season.weekIndex + 1 });
  h.title = h.textContent;
  h.style.margin = "0";
  h.style.fontSize = "13px";
  h.style.color = "var(--accent-2)";

  const tourInline = document.createElement("span");
  tourInline.className = "schedule-tournament-badge";
  tourInline.dataset.tb = "tournament-inline";
  tourInline.textContent = "🏟";
  tourInline.setAttribute("role", "img");
  updateScheduleTournament(tourInline);
  heading.append(h, tourInline);

  const btnGroup = document.createElement("div");
  btnGroup.style.cssText = "display:inline-flex; flex-wrap:wrap; gap:4px; align-items:center; max-width:100%;";

  const milCheck = player ? checkMilitaryTrigger(player, { allowEarlyVolunteer: true }) : { eligible: false };
  if (player && milCheck.eligible && !player.militaryDone && !player.militaryAttemptedThisSeason && player.stage !== "sangmu") {
    const milBtn = document.createElement("button");
    milBtn.type = "button";
    milBtn.id = "early-sangmu-btn";
    milBtn.textContent = isKo ? "상무" : "Sangmu";
    milBtn.title = t("v2.applySangmu");
    milBtn.style.cssText = "font-size:10px; padding:3px 6px; border-color:var(--accent-2); color:var(--accent-2);";
    milBtn.addEventListener("click", () => {
      const res = applyMilitaryService(player, "sangmu", { midSeason: true });
      const msg = res?.passed === false
        ? t("military.deferred")
        : t("military.completed", { option: t("military.option." + (res?.option || "sangmu")) });
      pushToast(msg, res?.passed === false ? "warn" : "good");
      saveGame();
      route("weekly");
    });
    btnGroup.appendChild(milBtn);
  }

  for (const shortcut of [
    {
      id: "open-achievements-quick-btn", tab: "ach",
      label: isKo ? "🏆 업적" : "🏆 Goals",
      title: isKo ? "회차 업적 & 라이벌·구단 도감" : "Career Achievements & Codex",
    },
    { id: "open-gear-quick-btn", tab: "gear", label: t("shop.tabGear") },
  ]) {
    const button = document.createElement("button");
    button.type = "button";
    button.id = shortcut.id;
    button.style.cssText = "font-size:11px; padding:3px 7px; white-space:nowrap;";
    button.textContent = shortcut.label;
    if (shortcut.title) button.title = shortcut.title;
    button.addEventListener("click", () => {
      state.paused = true;
      saveGame();
      route("shop", { mode: "rebirth", tab: shortcut.tab, returnView: "weekly" });
    });
    btnGroup.appendChild(button);
  }

  const shopBtn = document.createElement("button");
  shopBtn.type = "button";
  shopBtn.id = "open-career-shop-btn";
  shopBtn.style.cssText = "font-size:10.5px; padding:3px 7px; display:inline-flex; align-items:center; gap:4px; white-space:nowrap;";
  shopBtn.textContent = isKo ? "🛍️ 구단 상점" : "🛍️ Shop";
  shopBtn.title = isKo ? "구단 상점 (28종)" : "Career Shop (28 Items)";
  shopBtn.addEventListener("click", () => {
    state.paused = true;
    saveGame();
    route("shop", { mode: "career", returnView: "weekly" });
  });
  btnGroup.appendChild(shopBtn);

  topLine.append(heading, btnGroup);
  panel.appendChild(topLine);

  // 일시정지 배너 — 커스텀 생성 직후 등 정지 상태에서 즉시 진행 가능
  const pausedBanner = document.createElement("div");
  pausedBanner.className = "kairo-paused-banner";
  pausedBanner.dataset.tb = "paused-banner";
  pausedBanner.hidden = !state.paused || !!state.season.finished;
  const pausedTxt = document.createElement("span");
  pausedTxt.textContent = isKo ? "일시정지 중" : "Paused";
  const resumeBtn = document.createElement("button");
  resumeBtn.type = "button";
  resumeBtn.className = "primary";
  resumeBtn.style.cssText = "padding:3px 9px; font-size:10.5px; flex-shrink:0;";
  resumeBtn.textContent = `▶ ${t("v2.playBtn")}`;
  resumeBtn.addEventListener("click", () => {
    state.paused = false;
    updateSchedulePanel(panel);
    window.__updateHudChrome?.();
  });
  pausedBanner.appendChild(pausedTxt);
  pausedBanner.appendChild(resumeBtn);
  panel.appendChild(pausedBanner);

  // 요일 스트립 (월~일 7칸) — 날짜 라인 제거하여 카드 높이 절약
  const strip = document.createElement("div");
  strip.className = "daystrip";
  strip.dataset.tb = "strip";
  for (let i = 0; i < 7; i++) {
    const cell = document.createElement("div");
    cell.className = "daycell";
    cell.dataset.tbDay = String(i);
    cell.setAttribute("role", "img");
    if (i >= 5) cell.classList.add("weekend");

    const lbl = document.createElement("div");
    lbl.className = "label";
    const day = t("weekday." + DAY_KEYS[i]);
    lbl.textContent = isKo ? day : day.slice(0, 2);
    const val = document.createElement("div");
    val.className = "val";
    val.setAttribute("aria-hidden", "true");
    updateScheduleDay(cell, val, i);

    cell.appendChild(lbl);
    cell.appendChild(val);
    strip.appendChild(cell);
  }
  panel.appendChild(strip);
  return panel;
}

function updateScheduleTournament(badge) {
  const tournaments = state.player && state.gameDate
    ? getActiveTournaments(state.player.stage, state.gameDate)
    : [];
  const names = tournaments.map(tn => t("tournament." + tn.key)).join(" · ");
  badge.hidden = !names;
  badge.title = names;
  badge.setAttribute("aria-label", names);
}

function updateScheduleDay(cell, val, i) {
  const { weekActions, dayIndex } = state.season;
  const action = weekActions[i];
  let icon = "—";
  let label = t("common.dash");
  if (i >= 5) {
    icon = "⚾";
    label = t("weekly.valGame");
  } else if (action?.action === "train") {
    icon = "🏋";
    label = t("weekly.valTraining", { short: t("trainingShort." + action.detail) || action.detail });
  } else if (action?.action === "work") {
    icon = "💼";
    label = t("weekly.valWork");
  } else if (action) {
    icon = "💤";
    label = t("weekly.valRest");
  } else if (i === dayIndex) {
    icon = "▶";
    label = t("weekly.valPicking");
  }
  val.textContent = icon;
  cell.title = `${t("weekday." + DAY_KEYS[i])} · ${label}`;
  cell.setAttribute("aria-label", cell.title);
  cell.classList.toggle("done", i < 5 && i < dayIndex);
}

// 기존 element 의 텍스트/active 클래스만 갱신 — element 자체는 보존되어 클릭 미스 방지
function updateSchedulePanel(el) {
  if (!state.season) return;
  const title = el.querySelector("[data-tb='title']");
  if (title) {
    title.textContent = t("weekly.scheduleTitle", { week: state.season.weekIndex + 1 });
    title.title = title.textContent;
  }

  const pauseBtn = el.querySelector("[data-tb='pause']");
  if (pauseBtn) pauseBtn.textContent = state.paused ? t("weekly.btnPlay") : t("weekly.btnPause");

  const autoLine = el.querySelector("[data-tb='auto-mode']");
  if (autoLine) {
    autoLine.textContent = state.autoMode
      ? t("weekly.autoModeIndicator", { label: t("preset." + state.autoMode + ".label") })
      : "";
  }

  const pausedBanner = el.querySelector("[data-tb='paused-banner']");
  if (pausedBanner) {
    pausedBanner.hidden = !state.paused || !!state.season.finished;
  }
  const pausedInline = el.querySelector("[data-tb='paused-inline']");
  if (pausedInline) {
    pausedInline.hidden = !state.paused || !!state.season.finished;
  }

  const tourInline = el.querySelector("[data-tb='tournament-inline']");
  if (tourInline) updateScheduleTournament(tourInline);

  const speedBtns = el.querySelectorAll("[data-tb-speed]");
  for (const b of speedBtns) {
    if (+b.dataset.tbSpeed === state.tickSpeed) b.classList.add("primary");
    else b.classList.remove("primary");
  }

  for (const cell of el.querySelectorAll("[data-tb-day]")) {
    updateScheduleDay(cell, cell.querySelector(".val"), Number(cell.dataset.tbDay));
  }
}

function renderHeaderInfo(player, league, season) {
  const panel = document.createElement("section");
  panel.className = "panel player-vitals-panel";
  panel.style.padding = "8px 10px";

  // 핵심 요약 3칸 (부상 시 4칸) — 체력/컨디션/주차/자금은 상단 HUD로 일원화해 중복 제거.
  const grid = document.createElement("div");
  grid.className = "player-vitals-grid";

  const age = t("common.age", { age: player.age });
  const ageBlock = infoBlock(t("weekly.infoAge"), getLocale() === "ko" ? age : player.age, null, "sm");
  ageBlock.title = age;
  grid.appendChild(ageBlock);
  grid.appendChild(infoBlock(t("weekly.infoTalent"), t("talent." + player.talent), null, "sm"));
  // 종합 셀 하나에 타자 / 투수 OVR 합쳐 표시 — "타 35.2 / 투 30.1" 형식
  grid.appendChild(infoBlock(
    t("weekly.infoOverall"),
    t("weekly.batPitOvrVal", {
      bat: batterOVR(player).toFixed(1),
      pit: pitcherOVR(player).toFixed(1),
    }),
    null,
    "sm",
  ));
  if (player.injury) {
    const injBlock = infoBlock(
      t("weekly.infoInjury"),
      t("weekly.injuryVal", {
        type: t("injury." + player.injury.severity),
        weeks: player.injury.weeksLeft,
      }),
      "bad",
      "sm",
    );
    injBlock.style.gridColumn = "1 / -1";
    grid.appendChild(injBlock);
  }
  panel.appendChild(grid);

  const goal = getNextStageGoal(player, getLocale());
  if (goal) {
    const gBox = document.createElement("div");
    gBox.className = "scout-goal-bar";
    const gTop = document.createElement("div");
    gTop.className = "scout-goal-top";
    gTop.innerHTML = `<span class="scout-goal-label">🎯 ${goal.label}</span><span class="scout-goal-sub">${goal.sub}</span>`;
    const gTrack = document.createElement("div");
    gTrack.className = "scout-goal-track";
    const gFill = document.createElement("div");
    gFill.className = `scout-goal-fill${goal.pct >= 100 ? " is-ready" : ""}`;
    gFill.style.width = `${goal.pct}%`;
    gTrack.appendChild(gFill);
    gBox.append(gTop, gTrack);
    panel.appendChild(gBox);
  }
  return panel;
}

function createModalContextChip(isKo) {
  if (!state.player || !state.season) return null;
  const yr = state.gameDate?.year ?? 2027;
  const wk = (state.season.weekIndex ?? 0) + 1;
  const ovr = Math.round(overallScore(state.player));
  const chip = document.createElement("div");
  chip.className = "modal-context-chip";
  chip.textContent = isKo
    ? `${yr}년 · ${wk}주차 · OVR ${ovr}`
    : `Y${yr} · W${wk} · OVR ${ovr}`;
  return chip;
}

function infoBlock(label, value, tone, size = "md", sub = null) {
  const d = document.createElement("div");
  d.style.minWidth = size === "sm" ? "0" : "100px";

  const l = document.createElement("div");
  l.textContent = label;
  l.style.color = "var(--muted)";
  l.style.lineHeight = "1.2";
  l.style.fontSize = size === "sm" ? "10px" : "12px";

  const v = document.createElement("div");
  v.textContent = value;
  v.style.lineHeight = "1.2";
  v.style.fontWeight = "700";
  v.style.fontVariantNumeric = "tabular-nums";
  v.style.fontSize = size === "sm" ? "13px" : "18px";

  if (tone === "warn") v.style.color = "var(--warn)";
  if (tone === "bad") v.style.color = "var(--bad)";
  if (tone === "good") v.style.color = "var(--good)";

  d.appendChild(l);
  d.appendChild(v);

  if (sub) {
    const s = document.createElement("div");
    s.textContent = sub;
    s.style.color = "var(--accent-2)";
    s.style.fontSize = "10px";
    s.style.lineHeight = "1.2";
    s.style.marginTop = "1px";
    s.style.whiteSpace = "nowrap";
    s.style.overflow = "hidden";
    s.style.textOverflow = "ellipsis";
    d.appendChild(s);
  }
  return d;
}

// ─── Carousel slide body 함수들 (panel 없이 컨텐츠만) ──────────────
function renderTrainingDirectionBody(route) {
  const wrap = document.createElement("div");
  wrap.appendChild(renderAutoPanel(route));
  if (state.player.injury) {
    const n = document.createElement("div");
    n.className = "notice bad";
    n.style.marginTop = "10px";
    n.textContent = t("injury.inProgress", {
      type: t("injury." + state.player.injury.severity),
      weeks: state.player.injury.weeksLeft,
    });
    wrap.appendChild(n);

    if (canUndoInjuryWithAd(state.player, state.season)) {
      const isKoLoc = getLocale() === "ko";
      const healBtn = document.createElement("button");
      healBtn.type = "button";
      healBtn.id = "ad-undo-injury-inline-btn";
      healBtn.className = "gold";
      healBtn.style.cssText = "width:100%; margin-top:8px; padding:10px; font-size:12.5px; font-weight:700;";
      healBtn.textContent = isKoLoc
        ? "📺 광고 보고 부상·후유증 무르기 (시즌당 1회)"
        : "📺 Ad: Undo Injury & Stat Loss (1/season)";
      healBtn.addEventListener("click", async () => {
        healBtn.disabled = true;
        healBtn.textContent = t("weekly.adLoading");
        const ok = await showRewardedAd();
        if (ok && state.player) {
          const undoRes = undoInjuryWithAftereffect(state.player, state.season);
          if (undoRes.ok) {
            sfx("milestone");
            pushToast(
              isKoLoc
                ? "부상·후유증 복구 완료! (이번 시즌 무료 복구 사용됨)"
                : "Injury & aftereffects undone! (Season limit reached)",
              "good"
            );
            saveGame();
            route("weekly");
            return;
          }
        }
        healBtn.disabled = false;
        healBtn.textContent = isKoLoc
          ? "📺 광고 보고 부상·후유증 무르기 (시즌당 1회)"
          : "📺 Ad: Undo Injury & Stat Loss (1/season)";
      });
      wrap.appendChild(healBtn);
    }
  }
  if (state.season && !state.season.finished && !state.season.adCampUsed && state.player && !state.player.injury) {
    const campBtn = document.createElement("button");
    campBtn.type = "button";
    campBtn.className = "gold kairo-camp-btn";
    campBtn.textContent = t("weekly.adProCampBtn");
    campBtn.addEventListener("click", async () => {
      campBtn.disabled = true;
      campBtn.textContent = t("weekly.adLoading");
      const ok = await showRewardedAd();
      if (ok && state.player && state.season) {
        state.season.adCampUsed = true;
        for (const k of BATTER_STATS) {
          if (typeof state.player.batter?.[k] === "number") {
            const cap = getPlayerStatCap(state.player, k);
            state.player.batter[k] = +Math.min(cap, state.player.batter[k] + 2).toFixed(1);
          }
        }
        for (const k of PITCHER_STATS) {
          if (typeof state.player.pitcher?.[k] === "number") {
            const cap = getPlayerStatCap(state.player, k);
            state.player.pitcher[k] = +Math.min(cap, state.player.pitcher[k] + 2).toFixed(1);
          }
        }
        state.player.stamina = Math.min(state.player.maxStamina ?? 100, (state.player.stamina ?? 60) + 20);
        sfx("milestone");
        pushToast(t("weekly.adProCampDone"), "good");
        saveGame();
        route("weekly");
      } else {
        campBtn.disabled = false;
        campBtn.textContent = t("weekly.adProCampBtn");
      }
    });
    wrap.appendChild(campBtn);
  }
  if (state.season && !state.season.finished && state.player) {
    wrap.appendChild(renderPaidTrainingAccordion(route));
  }
  return wrap;
}

let paidTrainOpen = false;

function renderPaidTrainingAccordion(route) {
  const isKo = getLocale() === "ko";
  const player = state.player;
  const season = state.season;
  const box = document.createElement("div");
  box.className = "paid-train-box";

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "paid-train-toggle";
  const bal = Math.round(player?.money ?? 0);
  const usesUsd = isMlbCurrencyStage(player?.stage);
  const balanceLabel = isKo
    ? (usesUsd ? `${bal.toLocaleString()}만$` : formatKoreanMoney(bal))
    : `${bal.toLocaleString()}${usesUsd ? "0K$" : "0KW"}`;
  toggle.textContent = isKo
    ? `💰 유료 고급 특훈 (보유 ${balanceLabel}) ${paidTrainOpen ? "▲" : "▼"}`
    : `💰 Paid Pro Training (${balanceLabel}) ${paidTrainOpen ? "▲" : "▼"}`;
  toggle.addEventListener("click", () => {
    paidTrainOpen = !paidTrainOpen;
    box.replaceWith(renderPaidTrainingAccordion(route));
  });
  box.appendChild(toggle);

  if (!paidTrainOpen) return box;

  const list = document.createElement("div");
  list.className = "paid-train-list";
  for (const trn of PAID_TRAININGS) {
    const { amount, isMlb } = getPaidTrainingCost(trn, player);
    const costLabel = isMlb
      ? (isKo ? `${amount}만$` : `$${amount * 10}K`)
      : (isKo ? formatKoreanMoney(amount) : `${(amount * 10).toLocaleString()}K`);
    const usedSeason = season?.paidTrainCounts?.[trn.id] ?? 0;
    const usedWeek = (season?.paidTrainWeekIndex === season?.weekIndex ? season?.paidTrainWeekCounts?.[trn.id] : 0) ?? 0;
    const canAfford = bal >= amount;
    const withinLimit = usedSeason < trn.maxPerSeason && usedWeek < trn.weeklyLimit;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "paid-train-item";
    btn.disabled = !canAfford || !withinLimit;
    btn.innerHTML = `<div class="pt-head"><strong>${isKo ? trn.nameKo : trn.nameEn}</strong><span class="pt-cost">${costLabel}</span></div><div class="pt-desc">${isKo ? trn.descKo : trn.descEn} · ${trn.maxPerSeason - usedSeason}/${trn.maxPerSeason}</div>`;
    btn.addEventListener("click", () => {
      const res = executePaidTraining(player, season, trn.id);
      if (res.ok) {
        sfx("statUp");
        pushToast(isKo ? `💰 ${trn.nameKo} 완료!` : `💰 ${trn.nameEn} complete!`, "good");
        saveGame();
        route("weekly");
      }
    });
    list.appendChild(btn);
  }
  box.appendChild(list);
  return box;
}

function renderSeasonBody(player) {
  const wrap = document.createElement("div");
  wrap.className = "season-stat-cards";
  const s = player.seasonStats;
  const ba = s.ab > 0 ? formatBaseballRate(s.h / s.ab) : ".---";
  const ops = s.ab > 0 ? formatBaseballRate(calculateOps(s)) : "-";
  // IP — outs 단위 누적 (ipOuts) 우선. 없으면 ip 값(이닝) 그대로.
  const totalOuts = s.ipOuts ?? Math.round((s.ip ?? 0) * 3);
  const ipDisplay = totalOuts > 0 ? `${Math.floor(totalOuts / 3)}.${totalOuts % 3}` : "-";
  const ipForEra = totalOuts / 3;
  const era = ipForEra > 0 ? ((s.er / ipForEra) * 9).toFixed(2) : "-";

  const batCard = statBlock(t("weekly.seasonBatter"), "var(--accent)");
  batCard.body.appendChild(infoBlock(t("weekly.statG"),   s.games,    null, "sm"));
  batCard.body.appendChild(infoBlock(t("weekly.statPa"),  s.pa,       null, "sm"));
  batCard.body.appendChild(infoBlock(t("weekly.statH"),   s.h,        null, "sm"));
  batCard.body.appendChild(infoBlock(t("weekly.statHr"),  s.hr,       null, "sm"));
  batCard.body.appendChild(infoBlock(t("weekly.statR"),   s.r   ?? 0, null, "sm"));
  batCard.body.appendChild(infoBlock(t("weekly.statRbi"), s.rbi ?? 0, null, "sm"));
  batCard.body.appendChild(infoBlock(t("weekly.statBa"),  ba,         null, "sm"));
  batCard.body.appendChild(infoBlock(t("weekly.statOps"), ops,        null, "sm"));
  batCard.body.appendChild(infoBlock(t("weekly.statSb"),  s.sb  ?? 0, null, "sm"));
  batCard.body.appendChild(infoBlock(t("weekly.statHbp"), s.hbp ?? 0, null, "sm"));
  wrap.appendChild(batCard.root);

  const pitCard = statBlock(t("weekly.seasonPitcher"), "var(--accent-2)");
  pitCard.body.appendChild(infoBlock(t("weekly.statPitchG"), s.pitchG,    null, "sm"));
  pitCard.body.appendChild(infoBlock(t("weekly.statIp"),    ipDisplay,    null, "sm"));
  pitCard.body.appendChild(infoBlock(t("weekly.statEra"),   era,          null, "sm"));
  pitCard.body.appendChild(infoBlock(t("weekly.statKK"),    s.pK,         null, "sm"));
  pitCard.body.appendChild(infoBlock(t("weekly.statW"),     s.w  ?? 0,    null, "sm"));
  pitCard.body.appendChild(infoBlock(t("weekly.statL"),     s.l  ?? 0,    null, "sm"));
  pitCard.body.appendChild(infoBlock(t("weekly.statSv"),    s.sv ?? 0,    null, "sm"));
  wrap.appendChild(pitCard.root);

  // 이번 시즌의 대회 기록
  wrap.appendChild(renderSeasonTournaments(player));

  return wrap;
}

// 이번 시즌(현재 year) 의 대회 기록을 카드 형태로 — 각 토너먼트별 결과 + MVP 뱃지
function renderSeasonTournaments(player) {
  const wrap = document.createElement("div");
  wrap.style.background = "var(--panel-2)";
  wrap.style.border = "1px solid var(--border)";
  wrap.style.borderTop = "3px solid var(--good)";
  wrap.style.borderRadius = "8px";
  wrap.style.padding = "8px";
  wrap.style.marginTop = "8px";

  const h = document.createElement("h4");
  h.textContent = t("weekly.tournamentRecords");
  h.style.margin = "0 0 6px";
  h.style.fontSize = "11px";
  h.style.fontWeight = "700";
  h.style.letterSpacing = "0.3px";
  h.style.color = "var(--good)";
  wrap.appendChild(h);

  const year = state.gameDate?.year;
  const records = (player.tournamentHistory ?? []).filter(r => r.year === year);
  if (records.length === 0) {
    const none = document.createElement("div");
    none.className = "muted small";
    none.style.fontSize = "11px";
    none.textContent = t("weekly.noTournamentsYet");
    wrap.appendChild(none);
    return wrap;
  }
  for (const r of records) {
    const row = document.createElement("div");
    row.style.display = "flex";
    row.style.justifyContent = "space-between";
    row.style.alignItems = "center";
    row.style.padding = "3px 0";
    row.style.fontSize = "12px";

    const name = document.createElement("span");
    name.textContent = t("tournament." + r.tournamentKey);
    row.appendChild(name);

    const result = document.createElement("span");
    const resultColor = r.result === "champion" ? "var(--good)"
                      : r.result === "runner"   ? "var(--accent-2)"
                      : "var(--muted)";
    result.style.color = resultColor;
    result.style.fontWeight = "700";
    result.textContent = t("result." + r.result);
    if (r.mvp) {
      result.textContent += "  ★ " + t("weekly.mvpBadge");
    }
    row.appendChild(result);

    wrap.appendChild(row);
  }
  return wrap;
}

function renderLastWeekBody(results) {
  const wrap = document.createElement("div");
  if (!results || results.length === 0) {
    const none = document.createElement("div");
    none.className = "muted small";
    none.style.padding = "20px 0";
    none.style.textAlign = "center";
    none.textContent = t("weekly.noGamesYet");
    wrap.appendChild(none);
    return wrap;
  }
  for (const r of results) {
    const line = document.createElement("div");
    line.style.padding = "6px 0";
    line.style.borderBottom = "1px solid var(--border)";
    line.style.fontSize = "13px";
    const isMyGame = !!r.mainPlayer;
    const pendingLabel = r.pending ? (getLocale() === "ko" ? " · 승부처 진행 중" : " · Clutch PA pending") : "";
    const text = `${r.away.team.name} ${r.away.score} : ${r.home.score} ${r.home.team.name}${pendingLabel}`;
    line.innerHTML = `<span class="${isMyGame ? "big" : ""}">${text}</span>`;
    if (isMyGame) {
      const mp = r.mainPlayer;
      const detail = document.createElement("div");
      detail.style.marginTop = "4px";
      detail.style.display = "flex";
      detail.style.flexDirection = "column";
      detail.style.gap = "2px";

      if (mp.batterBox && mp.batterBox.pa > 0) {
        const batEvents = (mp.events ?? [])
          .filter(e => e.role === "batter")
          .map(e => t("event." + e.type))
          .join(" / ");
        const b = mp.batterBox;
        const bLine = document.createElement("div");
        bLine.className = "muted small";
        const recap = t("weekly.batterRecap", { pa: b.pa, h: b.h, hr: b.hr, k: b.k });
        bLine.innerHTML = `<span style="color:var(--accent)">${t("weekly.batLabel")}</span> ${recap}${batEvents ? ` — ${batEvents}` : ""}`;
        detail.appendChild(bLine);
        if ((b.hbp ?? 0) + (b.sb ?? 0) + (b.sf ?? 0) + (b.dp ?? 0) > 0) {
          const bLineExtra = document.createElement("div");
          bLineExtra.className = "muted small";
          bLineExtra.style.fontSize = "10.5px";
          bLineExtra.style.opacity = "0.7";
          bLineExtra.style.paddingLeft = "26px";
          bLineExtra.textContent = t("weekly.batterRecapExtra", {
            hbp: b.hbp ?? 0, sb: b.sb ?? 0, sf: b.sf ?? 0, dp: b.dp ?? 0,
          });
          detail.appendChild(bLineExtra);
        }
      }
      if (mp.pitcherBox) {
        const p = mp.pitcherBox;
        const pLine = document.createElement("div");
        pLine.className = "muted small";
        const recap = t("weekly.pitcherRecap", {
          er: p.er ?? 0, k: p.pK ?? 0, bb: p.pBB ?? 0, h: p.pH ?? 0,
        });
        pLine.innerHTML = `<span style="color:var(--accent-2)">${t("weekly.pitLabel")}</span> ${recap}`;
        detail.appendChild(pLine);
      }
      // POV 재생 버튼 (이벤트가 있을 때만)
      if ((mp.events ?? []).length > 0) {
        const playBtn = document.createElement("button");
        playBtn.style.cssText = "margin-top:5px; align-self:flex-start; padding:4px 10px; font-size:11px; background:var(--panel-2); border:1px solid var(--accent); color:var(--accent); border-radius:4px; cursor:pointer;";
        playBtn.textContent = t("weekly.btnReplay");
        playBtn.addEventListener("click", e => {
          e.preventDefault();
          openGameReplayModal(r);
        });
        detail.appendChild(playBtn);
      }
      line.appendChild(detail);
    }
    wrap.appendChild(line);
  }
  return wrap;
}

// 일반 경기 POV 미리보기 모달 — 메인 캐릭터 이벤트만 순차 재생.
// 결승 모달의 라인스코어/점수판은 생략, POV 씬 + 짧은 텍스트 로그만.
function openGameReplayModal(gameResult) {
  const events = gameResult.mainPlayer?.events ?? [];
  if (events.length === 0) return;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.position = "relative";
  dialog.style.maxWidth = "360px";

  // 헤더
  const header = document.createElement("div");
  header.style.cssText = "margin-bottom:8px; font-size:13px; font-weight:700; text-align:center;";
  const my = gameResult.home.team.isPlayerTeam ? gameResult.home : gameResult.away;
  const opp = my === gameResult.home ? gameResult.away : gameResult.home;
  const opponentColors = opponentUniformColors(opp.team)
    ?? opponentUniformColors(getClubById(opp.team?.clubId))
    ?? opponentUniformColors(findClubByTeamName(opp.team?.name));
  header.textContent = `${my.team.name} ${my.score} : ${opp.score} ${opp.team.name}`;
  dialog.appendChild(header);

  // POV 씬 컨테이너 — role 별 mode 가 다를 수 있으므로 동적 swap
  const sceneWrap = document.createElement("div");
  sceneWrap.style.cssText = "display:flex; justify-content:center; margin-bottom:8px; min-height:200px;";
  dialog.appendChild(sceneWrap);

  // 이벤트 로그 — 누적
  const logBox = document.createElement("div");
  logBox.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:6px 10px; max-height:100px; overflow-y:auto; font-size:11px; line-height:1.4; margin-bottom:10px;";
  dialog.appendChild(logBox);

  // 닫기 버튼
  const closeBtn = document.createElement("button");
  closeBtn.textContent = t("common.close") || "닫기";
  closeBtn.style.cssText = "width:100%; padding:8px; font-size:13px;";
  closeBtn.addEventListener("click", e => {
    e.preventDefault();
    cancelled = true;
    backdrop.remove();
  });
  dialog.appendChild(closeBtn);

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  let cancelled = false;
  let currentScene = null;
  let currentMode = null;

  (async function run() {
    for (const ev of events) {
      if (cancelled) return;
      // 교체/대타/대주자 등 시스템 이벤트와 도루는 POV 투구 없이 로그만.
      if (isLogOnlyLiveEvent(ev)) {
        const row = document.createElement("div");
        const lbl = t("event." + ev.type) || ev.type;
        let detail;
        if (ev.type === "PIT_CHANGE") {
          detail = `${t("event.pitOut")} ${ev.from} / ${t("event.pitIn")} ${ev.to}`;
        } else {
          const arrow = ev.from ? `${ev.from} → ` : "";
          detail = ev.to ? `${arrow}${ev.to}` : "";
        }
        row.innerHTML = `<span style="color:var(--muted); font-weight:700">[${ev.inning}] ${lbl}</span> ${detail}`;
        logBox.appendChild(row);
        logBox.scrollTop = logBox.scrollHeight;
        await new Promise(r => setTimeout(r, 120));
        continue;
      }
      const mode = ev.role === "batter" ? "bat" : "pit";
      if (mode !== currentMode) {
        currentScene = createPOVScene(mode, { opponentColors });
        while (sceneWrap.firstChild) sceneWrap.removeChild(sceneWrap.firstChild);
        sceneWrap.appendChild(currentScene.el);
        currentMode = mode;
      }
      await currentScene.playPitch(ev);
      if (cancelled) return;
      const row = document.createElement("div");
      const roleColor = ev.role === "batter" ? "var(--accent)" : "var(--accent-2)";
      const roleLbl = ev.role === "batter" ? t("weekly.batLabel") : t("weekly.pitLabel");
      row.innerHTML = `<span style="color:${roleColor}; font-weight:700">[${ev.inning}] ${roleLbl}</span> ${t("event." + ev.type)}`;
      logBox.appendChild(row);
      logBox.scrollTop = logBox.scrollHeight;
      await new Promise(r => setTimeout(r, 150));
    }
  })();
}

function renderStandingsBody(league) {
  const wrap = document.createElement("div");
  const head = t("weekly.standingsHead");
  const table = document.createElement("table");
  table.style.fontSize = "12px";
  const thead = document.createElement("thead");
  thead.innerHTML = `<tr><th>${head.rank}</th><th>${head.team}</th><th>${head.w}</th><th>${head.l}</th><th>${head.t}</th><th>${head.pct}</th></tr>`;
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  const sorted = standings(league);
  sorted.forEach((tm, i) => {
    const tr = document.createElement("tr");
    if (tm.isPlayerTeam) tr.className = "me";
    const total = tm.record.w + tm.record.l;
    const pct = total > 0 ? (tm.record.w / total).toFixed(3).replace(/^0/, "") : ".---";
    tr.innerHTML = `<td>${i + 1}</td><td>${tm.name}</td><td class="num">${tm.record.w}</td><td class="num">${tm.record.l}</td><td class="num">${tm.record.t}</td><td class="num">${pct}</td>`;
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  wrap.appendChild(table);
  return wrap;
}

// 시즌 종료 화면용 — 능력치 (레이더 + 막대 그래프) body
function renderAttributesBody(player) {
  const wrap = document.createElement("div");
  const chances = appearanceChance(player, getPlayerTeam(state.league));
  const statLabels = getStatLabels();

  const row = document.createElement("div");
  row.style.display = "flex";
  row.style.gap = "8px";
  row.style.alignItems = "flex-start";

  const radarBox = document.createElement("div");
  radarBox.style.flex = "0 0 auto";
  const labels = [...BATTER_STATS, ...PITCHER_STATS];
  const values = {};
  for (const s of BATTER_STATS) values[s] = player.batter[s];
  for (const s of PITCHER_STATS) values[s] = player.pitcher[s];
  // 그래프 max — stage base cap + 스탯별 영구 캡 보너스 반영해 동적 조정.
  // 레이다는 전 축 공통 max 라서 가장 큰 스탯 캡(getPlayerMaxStatCap)에 맞춤 — 한 축도 안 넘치게.
  // 막대는 각 스탯의 개별 캡으로 채움률 표시.
  const radarMax = getPlayerMaxStatCap(player);
  radarBox.appendChild(createRadarSVG(values, labels, {
    size: 160, min: 0, max: radarMax, labelMap: statLabels,
  }));
  row.appendChild(radarBox);

  const barsCol = document.createElement("div");
  barsCol.style.flex = "1 1 0";
  barsCol.style.minWidth = "0";
  barsCol.style.display = "flex";
  barsCol.style.flexDirection = "column";
  barsCol.style.gap = "3px";
  const gb = getEquippedShopBonuses(player) ?? {};
  const STAT_GEAR_BONUS_KEY = {
    contact: "contactBonus",
    power: "powerBonus",
    eye: "eyeBonus",
    speed: "speedBonus",
    defense: "defenseBonus",
    velocity: "velocityBonus",
    control: "controlBonus",
    breaking: "breakingBonus",
    mental: "mentalBonus",
  };
  for (const s of BATTER_STATS) {
    const baseVal = Number(player.batter[s] ?? 0);
    const bonusVal = Math.max(0, +(Number(gb[STAT_GEAR_BONUS_KEY[s]] ?? 0)).toFixed(1));
    barsCol.appendChild(statBarRow(statLabels[s], baseVal, "var(--accent)", getPlayerStatCap(player, s), bonusVal));
  }
  for (const s of PITCHER_STATS) {
    const baseVal = Number(player.pitcher[s] ?? 0);
    const bonusVal = Math.max(0, +(Number(gb[STAT_GEAR_BONUS_KEY[s]] ?? 0)).toFixed(1));
    barsCol.appendChild(statBarRow(statLabels[s], baseVal, "var(--accent-2)", getPlayerStatCap(player, s), bonusVal));
  }
  row.appendChild(barsCol);
  wrap.appendChild(row);
  return wrap;
}

const PRESET_ICON_MAP = {
  slugger: "drill_weight",
  contact: "drill_batting",
  speedster: "drill_running",
  defender: "drill_fielding",
  batter_balance: "shop_custom_gear",
  fireballer: "drill_pitching",
  finesse: "shop_coach_whistle",
  pitcher_balance: "drill_pitching",
  two_way: "drill_batting",
  recovery: "drill_mental",
};

function renderAutoPanel(route) {
  const wrap = document.createElement("div");
  wrap.className = "kairo-preset-wrap";

  const isKo = getLocale() === "ko";
  const selectedCat = activePresetCat || inferPresetCategory(state.autoMode, state.player?.talent);

  // 카테고리 필터 바 (타격 / 투구 / 종합·회복) — 10개 버튼 동시 노출 과밀 해소
  const catBar = document.createElement("div");
  catBar.className = "preset-cat-bar";
  catBar.setAttribute("role", "tablist");
  for (const cat of PRESET_CATEGORIES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `preset-cat-pill${cat.key === selectedCat ? " is-active" : ""}`;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(cat.key === selectedCat));
    const hasUnclaimedHint = cat.presets.some((pk) => {
      const h = getActiveCoachHintForPreset(state.season, pk);
      return h && !h.claimedThisWeek;
    });
    btn.textContent = `${isKo ? cat.labelKo : cat.labelEn}${hasUnclaimedHint ? " ⚡" : ""}`;
    btn.addEventListener("click", () => {
      activePresetCat = cat.key;
      const next = renderAutoPanel(route);
      wrap.replaceWith(next);
    });
    catBar.appendChild(btn);
  }
  wrap.appendChild(catBar);

  const grid = document.createElement("div");
  grid.className = "kairo-preset-grid";

  const activeCatDef = PRESET_CATEGORIES.find((c) => c.key === selectedCat) ?? PRESET_CATEGORIES[0];
  const visibleKeys = activeCatDef.presets.filter((k) => k in AUTO_PRESETS);

  // 다른 카테고리에 코치 합류(!) 힌트가 있으면 섞어 넣지 않고 1줄 바로가기 배너로 안내
  const otherHintCat = PRESET_CATEGORIES.find((c) => c.key !== selectedCat && c.presets.some((pk) => Boolean(getActiveCoachHintForPreset(state.season, pk))));
  if (otherHintCat) {
    const jump = document.createElement("button");
    jump.type = "button";
    jump.className = "kairo-coach-hint-badge coach-cat-jump";
    jump.textContent = isKo
      ? `⚡ [${otherHintCat.labelKo}] 탭에 코치 합류 특훈! → 보기`
      : `⚡ Coach Combo in [${otherHintCat.labelEn}] → View`;
    jump.addEventListener("click", () => {
      activePresetCat = otherHintCat.key;
      const next = renderAutoPanel(route);
      wrap.replaceWith(next);
    });
    wrap.appendChild(jump);
  }

  for (const key of visibleKeys) {
    const active = state.autoMode === key;
    const hint = getActiveCoachHintForPreset(state.season, key);
    const card = document.createElement("button");
    card.type = "button";
    card.className = `kairo-preset-card${active ? " is-active" : ""}${hint ? " has-coach-hint" : ""}`;
    card.dataset.presetKey = key;

    const head = document.createElement("div");
    head.className = "kairo-preset-head";
    const ico = document.createElement("img");
    ico.className = "pixel-canvas kairo-preset-icon";
    ico.width = 24;
    ico.height = 24;
    ico.alt = "";
    ico.src = getIconAsset(PRESET_ICON_MAP[key] || "drill_batting");
    head.appendChild(ico);

    const lbl = document.createElement("span");
    lbl.textContent = t("preset." + key + ".label");
    head.appendChild(lbl);

    if (hint) {
      const badge = document.createElement("span");
      badge.className = `kairo-coach-hint-badge${hint.claimedThisWeek ? " is-claimed" : ""}`;
      badge.textContent = hint.claimedThisWeek
        ? (isKo ? "완료" : "Done")
        : `! ×${Number(hint.mult || 1.3).toFixed(2)}`;
      badge.title = isKo ? `${hint.nameKo} 합류` : `${hint.nameEn} Joined`;
      card.appendChild(badge);
    }

    card.title = hint
      ? `${t("preset." + key + ".desc")} · ⚡ ${isKo ? hint.nameKo : hint.nameEn}`
      : t("preset." + key + ".desc");
    const desc = document.createElement("div");
    desc.className = "kairo-preset-desc";
    desc.textContent = t("preset." + key + ".desc");

    card.appendChild(head);
    card.appendChild(desc);

    card.addEventListener("click", () => {
      state.autoMode = key;
      activePresetCat = inferPresetCategory(key, state.player?.talent);
      state.trainSwitchAcked = false;   // 방향 바꾸면 새 방향의 cap 도달 안내 재활성화
      const summary = autoFillWeek(key);
      saveGame();
      route("weekly");
      const msgs = [t("weekly.autoToggleOn", { label: t("preset." + key + ".label") })];
      if (summary.days.length > 0) msgs.push(t("weekly.autoDays", { days: summary.days.length }));
      if (summary.crits > 0) msgs.push(t("weekly.autoCrits", { count: summary.crits }));
      if (summary.newInjury) msgs.push(t("weekly.autoInjury"));
      showCriticalToast(msgs.join(" · "));
    });
    grid.appendChild(card);
  }
  wrap.appendChild(grid);
  return wrap;
}

let lastToastSfxAt = 0;
let toastQueue = [];
const TOAST_MAX_VISIBLE = 2;
const TOAST_MAX_QUEUED_NON_URGENT = 4;
const TOAST_MAX_DEFER_MS = 4000;

// 대기열에는 아직 화면에 나오지 않은 토스트만 보관한다.
function showToast(msg, kind = "good") {
  let stack = document.querySelector(".kairo-toast-stack");
  if (!stack) {
    stack = document.createElement("div");
    stack.className = "kairo-toast-stack";
    (document.querySelector(".topbar") ?? document.body).appendChild(stack);
  }
  toastQueue.push({ msg, kind, waitedMs: 0 });
  // 비어 있는 표시 칸만큼은 대기 한도에 더해, 한꺼번에 들어온 앞쪽 알림이 버려지지 않게 한다.
  const freeSlots = Math.max(0, TOAST_MAX_VISIBLE - stack.children.length);
  const cap = TOAST_MAX_QUEUED_NON_URGENT + freeSlots;
  while (toastQueue.filter(toast => toast.kind !== "bad").length > cap) {
    toastQueue.splice(toastQueue.findIndex(toast => toast.kind !== "bad"), 1);
  }
  runToastClock(stack);
}

function revealToast(stack, { msg, kind }, now) {
  const colors = {
    good: { bg: "#ffe259", fg: "#3b2412", border: "#4a3321", shadow: "rgba(74,51,33,0.45)" },
    bad:  { bg: "#ffe5e5", fg: "#991b1b", border: "#991b1b", shadow: "rgba(153,27,27,0.35)" },
    info: { bg: "#fff9ea", fg: "#1d522b", border: "#4a3321", shadow: "rgba(74,51,33,0.35)" },
  };
  const c = colors[kind] ?? colors.good;
  const el = document.createElement("div");
  el.className = `kairo-toast kairo-toast-${kind}`;
  el.textContent = msg;
  Object.assign(el.style, {
    background: c.bg,
    color: c.fg,
    borderColor: c.border,
    boxShadow: `0 3px 0 ${c.border}, 0 8px 18px ${c.shadow}`,
  });
  el._toast = { shownMs: 0, fading: false };
  stack.appendChild(el);
  if (kind === "good" && now - lastToastSfxAt > 600) {
    lastToastSfxAt = now;
    sfx("milestone");
  }
}

// 토스트 시계 — 스택당 하나. 모달에 가려지지 않은 시간만 표시 시간으로 센다.
// 아직 한 번도 보이지 않은 비긴급 토스트는 TOAST_MAX_DEFER_MS 이상 가려져 있으면 낡은 알림으로 버린다.
// 긴급(bad) 토스트는 버리지 않고 모달이 닫히면 보여 준다.
const TOAST_VISIBLE_MS = 1800;
const TOAST_FADE_MS = 350;
const TOAST_TICK_MS = 150;
const TOAST_COVER_SELECTOR = ".modal-backdrop, [data-modal]:not(dialog), dialog[open]";
function runToastClock(stack) {
  if (stack._toastClock) return;
  let last = Date.now();
  const step = () => {
    const now = Date.now();
    const dt = Math.max(0, Math.min(now - last, 2 * TOAST_TICK_MS));
    last = now;
    if (!stack.isConnected) { stack._toastClock = null; return; }
    if (document.querySelector(TOAST_COVER_SELECTOR)) {
      toastQueue = toastQueue.filter(toast => {
        if (toast.kind === "bad") return true;
        toast.waitedMs += dt;
        return toast.waitedMs < TOAST_MAX_DEFER_MS;
      });
    } else {
      for (const el of stack.children) {
        const info = el._toast;
        if (info.fading) continue;
        info.shownMs += dt;
        if (info.shownMs >= TOAST_VISIBLE_MS) {
          info.fading = true;
          el.style.opacity = "0";
          setTimeout(() => el.remove(), TOAST_FADE_MS);
        }
      }
      while (stack.children.length < TOAST_MAX_VISIBLE && toastQueue.length > 0) {
        revealToast(stack, toastQueue.shift(), now);
      }
    }
    if (stack.children.length === 0 && toastQueue.length === 0) {
      stack.remove();
      stack._toastClock = null;
      return;
    }
    stack._toastClock = setTimeout(step, TOAST_TICK_MS);
  };
  stack._toastClock = true;
  // 같은 턴에 렌더가 모달을 연 뒤 판단하도록 첫 확인은 마이크로태스크로 미룬다.
  queueMicrotask(step);
}

// 부상 토스트 — applyInjury 에서 set 한 _isNew 플래그를 감지해 한 번만 띄움.
// 부위/수술/후유증 정보가 있으면 우선 노출.
function showInjuryToastIfNeeded(route = null) {
  const inj = state.player?.injury;
  if (!inj?._isNew) return;

  const hasAftereffect = Boolean(inj.aftereffect && inj.aftereffect.affected?.length > 0);
  if (inj.surgery || hasAftereffect) {
    state.paused = true;
    const modalMsg = inj.surgery
      ? t("injury.surgery", { part: t("bodyPart." + (inj.bodyPart || "shoulder")), weeks: inj.weeksLeft })
      : `${t("injury.detectedWithPart", {
          part: t("bodyPart." + (inj.bodyPart || "shoulder")),
          type: t("injury." + inj.severity),
          weeks: inj.weeksLeft,
        })}\n${t("injury.aftereffect")}`;
    showInjuryModal(modalMsg, route);   // 수술/영구후유증 부상은 컷 모달 + 광고 무르기 제공
  } else if (inj.bodyPart) {
    showToast(t("injury.detectedWithPart", {
      part: t("bodyPart." + inj.bodyPart),
      type: t("injury." + inj.severity),
      weeks: inj.weeksLeft,
    }), "bad");
  } else {
    showToast(t("injury.detected", {
      type: t("injury." + inj.severity),
      weeks: inj.weeksLeft,
    }), "bad");
  }
  inj._isNew = false;
}

// 큰 부상(수술/후유증) 컷 모달 — eventInjury 일러스트 + 메시지 + 광고 무르기.
function showInjuryModal(msg, route = null) {
  sfx("bad");
  const isKo = getLocale() === "ko";
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.maxWidth = "340px";
  const h = document.createElement("h2");
  h.style.color = "var(--bad)";
  h.textContent = t("injury.modalTitle");
  dialog.appendChild(h);
  dialog.appendChild(eventCut("eventInjury"));
  const p = document.createElement("p");
  p.className = "muted small";
  p.style.cssText = "margin:0 0 12px; line-height:1.5; white-space:pre-line;";
  p.textContent = msg;
  dialog.appendChild(p);

  if (canUndoInjuryWithAd(state.player, state.season)) {
    const adBtn = document.createElement("button");
    adBtn.type = "button";
    adBtn.id = "ad-undo-injury-modal-btn";
    adBtn.className = "gold";
    adBtn.style.cssText = "width:100%; padding:10px; font-weight:800; margin-bottom:8px; font-size:12.5px;";
    adBtn.textContent = isKo
      ? "📺 광고 보고 부상·후유증 무르기 (시즌당 1회)"
      : "📺 Ad: Undo Injury & Stat Loss (1/season)";
    adBtn.addEventListener("click", async () => {
      adBtn.disabled = true;
      adBtn.textContent = t("weekly.adLoading");
      const ok = await showRewardedAd();
      if (ok && state.player) {
        const res = undoInjuryWithAftereffect(state.player, state.season);
        if (res.ok) {
          sfx("milestone");
          pushToast(
            isKo
              ? "부상·후유증 무르기 완료! (이번 시즌 무료 복구 사용됨)"
              : "Injury & aftereffects undone! (Season limit reached)",
            "good"
          );
          saveGame();
          backdrop.remove();
          route?.("weekly");
          return;
        }
      }
      adBtn.disabled = false;
      adBtn.textContent = isKo
        ? "📺 광고 보고 부상·후유증 무르기 (시즌당 1회)"
        : "📺 Ad: Undo Injury & Stat Loss (1/season)";
    });
    dialog.appendChild(adBtn);
  }

  const btn = document.createElement("button");
  btn.className = "primary";
  btn.style.cssText = "width:100%; padding:11px; font-weight:700;";
  btn.textContent = t("common.confirm");
  btn.addEventListener("click", e => { e.preventDefault(); backdrop.remove(); });
  dialog.appendChild(btn);
  backdrop.appendChild(dialog);
  backdrop.addEventListener("click", e => { if (e.target === backdrop) backdrop.remove(); });
  document.body.appendChild(backdrop);
}

// pendingToasts 큐를 소비 — 동일 메시지 압축 + 긴급(bad) 우선으로 대기열에 추가.
function drainPendingToasts() {
  const queue = state.pendingToasts ?? [];
  if (queue.length === 0) return;
  const merged = [];
  for (const item of queue) {
    const prev = merged.find((m) => m.msg === item.msg && m.kind === item.kind);
    if (prev) prev.count += 1;
    else merged.push({ msg: item.msg, kind: item.kind, count: 1 });
  }
  merged.sort((a, b) => (a.kind === "bad" ? -1 : 0) - (b.kind === "bad" ? -1 : 0));
  state.pendingToasts = [];
  for (const toast of merged) {
    const label = toast.count > 1 ? `${toast.msg} (x${toast.count})` : toast.msg;
    showToast(label, toast.kind);
  }
}

// 호환: 옛 이름 그대로 호출하는 곳을 위해 별칭
function showCriticalToast(msg) { showToast(msg, "good"); }

// 능력치 1개 행 — 라벨 + 막대 그래프 + 수치. STAT_CAP(150) 기준.
function statBarRow(label, value, color, max = 150, gearBonus = 0) {
  const row = document.createElement("div");
  row.className = "stat-row";

  const n = document.createElement("div");
  n.className = "stat-name";
  n.textContent = label;

  const bar = document.createElement("div");
  bar.className = "stat-bar";
  const fill = document.createElement("div");
  fill.className = "stat-fill";
  fill.style.background = color;
  fill.style.width = `${Math.min(100, ((value + gearBonus) / max) * 100)}%`;
  bar.appendChild(fill);

  const v = document.createElement("div");
  v.className = "stat-val";
  v.style.color = color;
  v.style.fontWeight = "600";
  // 소수 1자리 — 훈련 1회 +0.2 같은 작은 증가도 보이게 (정수 반올림은 누적돼야 변함).
  const baseTxt = (Math.round(value * 10) / 10).toFixed(1);
  if (gearBonus >= 0.1) {
    const bTxt = Number.isInteger(gearBonus) ? String(gearBonus) : gearBonus.toFixed(1);
    v.textContent = `${baseTxt} (+${bTxt}🏆)`;
    v.title = `${baseTxt} + ${bTxt} (Gear)`;
  } else {
    v.textContent = baseTxt;
  }

  row.appendChild(n);
  row.appendChild(bar);
  row.appendChild(v);
  return row;
}

// 시즌성적 좌/우 컬럼 — 컬러 상단 보더 + 패널2 배경으로 영역 시각 구분
function statBlock(title, accent) {
  const root = document.createElement("div");
  root.className = "stat-card";
  root.style.flex = "1 1 180px";
  root.style.minWidth = "160px";
  root.style.background = "var(--panel-2)";
  root.style.border = "1px solid var(--border)";
  root.style.borderTop = `3px solid ${accent}`;
  root.style.borderRadius = "8px";

  const h = document.createElement("h4");
  h.textContent = title;
  h.style.color = accent;
  h.style.fontSize = "11px";
  h.style.fontWeight = "700";
  h.style.letterSpacing = "0.3px";
  root.appendChild(h);

  // 컴팩트 grid — 안드로이드 폭 기준 3-col 로 강제 (6칸 → 2줄 / 4칸 → 1.x 줄)
  const body = document.createElement("div");
  body.className = "stat-card-grid";
  root.appendChild(body);

  return { root, body };
}

// (구) renderLastWeekResults / renderStandings — carousel slide body 로 대체됨.

// ─────────────── 시즌 종료 + 휴식기 ───────────────
// 시즌 종료 carousel 인덱스
let seasonEndCarouselIdx = 0;

// 리그(단계)별 경쟁 수준 가중치 — 커리어 하이 판정용.
// 같은 기록이면 상위 리그가 채택되고, 상위 리그의 다소 낮은 기록도 가중 환산 시 하위 리그를 이길 수 있다.
const CAREER_HIGH_LEAGUE_WEIGHT = {
  high:    1,
  univ:    2,
  pro2:    3,   // KBO 2군
  npb2:    4,   // NPB 2군
  mlb_a:   4,   // 싱글A
  mlb_aa:  5,   // AA
  pro1:    6,   // KBO 1군
  mlb_aaa: 7,   // AAA
  npb:     7.5, // NPB 1군
  mlb:     9,   // 메이저
};
const CAREER_HIGH_MIN_ERA_OUTS = 10 * 3;

function careerHighLeagueWeight(stage) {
  return CAREER_HIGH_LEAGUE_WEIGHT[stage] ?? 1;
}

// 커리어 하이 grid — careerHistory + 현재 시즌의 stat별 최고 기록.
// 일반 기록은 리그 가중치를 적용한다. ERA는 10이닝 이상 시즌의 원본 수치로 비교한다.
function renderCareerHighGrid(player) {
  const seasons = [
    ...(player.careerHistory ?? []).map(h => ({ stats: h.stats ?? {}, stage: h.stage })),
    { stats: player.seasonStats ?? {}, stage: player.stage },
  ];

  const formatOutsAsIp = o => `${Math.floor(o / 3)}.${o % 3}`;
  const getOuts = stats => stats.ipOuts ?? Math.round((stats.ip ?? 0) * 3);
  // higher-better: value × weight 최대인 시즌 채택. valid(s) 로 자격 거른다.
  function bestHigh(getValue, valid = () => true) {
    let bestScore = -Infinity, bestVal = 0, bestStage = null;
    for (const s of seasons) {
      if (!valid(s.stats)) continue;
      const v = getValue(s.stats);
      if (v == null) continue;
      const score = v * careerHighLeagueWeight(s.stage);
      if (score > bestScore) { bestScore = score; bestVal = v; bestStage = s.stage; }
    }
    return { val: bestVal, stage: bestStage };
  }

  let bestEra = null;
  for (const { stats, stage } of seasons) {
    const outs = getOuts(stats);
    if (outs < CAREER_HIGH_MIN_ERA_OUTS) continue;
    const val = stats.er * 27 / outs;
    if (!Number.isFinite(val)) continue;
    if (!bestEra || val < bestEra.val || (
      val === bestEra.val && careerHighLeagueWeight(stage) > careerHighLeagueWeight(bestEra.stage)
    )) {
      bestEra = { val, stage };
    }
  }

  const stageLabel = stage => (stage ? t("stage." + stage) : null);

  const ba  = bestHigh(s => (s.ab > 0 ? s.h / s.ab : null), s => s.ab > 0);
  const hr  = bestHigh(s => s.hr ?? 0);
  const h   = bestHigh(s => s.h ?? 0);
  const kk  = bestHigh(s => s.pK ?? 0);
  // 이닝은 float 가 아닌 아웃 수로 비교/표시 (59.33 → "59.3" 오표기 방지).
  const ip  = bestHigh(getOuts);
  const pa  = bestHigh(s => s.pa ?? 0);
  const g   = bestHigh(s => s.games ?? 0);

  const baStr  = ba.stage ? ba.val.toFixed(3).replace(/^0/, "") : ".---";
  const eraStr = bestEra ? bestEra.val.toFixed(2) : "-";

  const grid = document.createElement("div");
  grid.style.display = "grid";
  grid.style.gridTemplateColumns = "repeat(4, minmax(0, 1fr))";
  grid.style.gap = "6px 8px";

  grid.appendChild(infoBlock(t("weekly.statBa"), baStr, null, "sm", stageLabel(ba.stage)));
  grid.appendChild(infoBlock(t("weekly.statHr"), hr.val, null, "sm", stageLabel(hr.stage)));
  grid.appendChild(infoBlock(t("weekly.statH"),  h.val,  null, "sm", stageLabel(h.stage)));
  grid.appendChild(infoBlock(t("weekly.statEra"), eraStr, null, "sm", stageLabel(bestEra?.stage)));
  grid.appendChild(infoBlock(t("weekly.statKK"),  kk.val, null, "sm", stageLabel(kk.stage)));
  grid.appendChild(infoBlock(t("weekly.statIp"),  formatOutsAsIp(ip.val), null, "sm", stageLabel(ip.stage)));
  grid.appendChild(infoBlock(t("weekly.statPa"),  pa.val, null, "sm", stageLabel(pa.stage)));
  grid.appendChild(infoBlock(t("weekly.statG"),   g.val,  null, "sm", stageLabel(g.stage)));

  return grid;
}

// 통산 기록 슬라이드 — 누적 stat (시즌 종료 시점에 시즌 결과 합산 후 표시되도록 시즌 시점 stats + 누적 추가)
// ─── 리그 그룹 (통산 기록·우승/준우승 분리 단위 — B안) ────────────────
// 실제 야구처럼 KBO·MLB 통산은 분리. 마이너(2군/AAA 이하)도 별도.
const LEAGUE_GROUPS = ["high", "univ", "kbo1", "kbo2", "npb1", "npb2", "mlbMajor", "mlbMinor"];

function leagueGroupOfStage(stage) {
  switch (stage) {
    case "high": return "high";
    case "univ": return "univ";
    case "pro1": return "kbo1";
    case "pro2": return "kbo2";
    case "npb":  return "npb1";
    case "npb2": return "npb2";
    case "mlb":  return "mlbMajor";
    case "mlb_a": case "mlb_aa": case "mlb_aaa": return "mlbMinor";
    default: return null;
  }
}

// 대회 키 → 리그 그룹. HS 토너먼트 / 대학(_univ) / KBO PO(kbo_) / NPB PO(npb_) / MLB PO(mlb_).
function leagueGroupOfTournament(key) {
  if (!key) return null;
  if (key.startsWith("kbo_")) return "kbo1";
  if (key.startsWith("npb_")) return "npb1";
  if (key.startsWith("mlb_")) return "mlbMajor";
  if (key.startsWith("univ_") || key.endsWith("_univ")) return "univ";
  return "high";
}

function renderCareerTotalsBody(player) {
  // 리그별 분리 집계. careerHistory 의 시즌별 stats 를 리그 그룹으로 묶고,
  // 아직 careerStats/careerHistory 에 안 들어간 현재 시즌(seasonStats)은 현재 stage 그룹에 더해 미리 반영.
  const groups = {};
  const ensure = g => (groups[g] ??= { games: 0, ab: 0, h: 0, hr: 0, pK: 0, ipOuts: 0, er: 0 });
  const addStats = (g, s) => {
    if (!g || !s) return;
    const a = ensure(g);
    a.games += s.games ?? 0;
    a.ab += s.ab ?? 0;
    a.h  += s.h  ?? 0;
    a.hr += s.hr ?? 0;
    a.pK += s.pK ?? 0;
    a.ipOuts += s.ipOuts ?? Math.round((s.ip ?? 0) * 3);
    a.er += s.er ?? 0;
  };
  for (const h of (player.careerHistory ?? [])) addStats(leagueGroupOfStage(h.stage), h.stats);
  addStats(leagueGroupOfStage(player.stage), player.seasonStats);

  const played = LEAGUE_GROUPS.filter(g => groups[g] && (groups[g].games > 0 || groups[g].ipOuts > 0));

  const wrap = document.createElement("div");
  if (played.length === 0) {
    const none = document.createElement("div");
    none.className = "muted small";
    none.style.cssText = "padding:4px 2px; font-size:11px;";
    none.textContent = t("weekly.careerNoGames");
    wrap.appendChild(none);
    return wrap;
  }

  const table = document.createElement("table");
  table.style.cssText = "width:100%; border-collapse:collapse; font-size:11px;";
  const thead = document.createElement("tr");
  for (const [label, alignNum] of [
    [t("weekly.ctLeague"), false], [t("weekly.ctG"), true], [t("weekly.ctAvg"), true],
    [t("weekly.ctHr"), true], [t("weekly.ctIp"), true], [t("weekly.ctEra"), true], [t("weekly.ctK"), true],
  ]) {
    const th = document.createElement("th");
    th.textContent = label;
    th.style.cssText = `padding:3px 4px; font-size:10px; color:var(--muted); text-align:${alignNum ? "right" : "left"};`;
    thead.appendChild(th);
  }
  table.appendChild(thead);

  for (const g of played) {
    const a = groups[g];
    const ba = a.ab > 0 ? (a.h / a.ab).toFixed(3).replace(/^0/, "") : ".---";
    const ip = a.ipOuts / 3;
    const era = ip > 0 ? ((a.er / ip) * 9).toFixed(2) : "-";
    const tr = document.createElement("tr");
    const cells = [
      [t("weekly.leagueGroup." + g), false],
      [String(a.games), true],
      [ba, true],
      [String(a.hr), true],
      [ip >= 1 ? ip.toFixed(0) : (ip > 0 ? ip.toFixed(1) : "-"), true],
      [era, true],
      [a.pK > 0 ? String(a.pK) : "-", true],
    ];
    for (const [val, alignNum] of cells) {
      const td = document.createElement("td");
      td.textContent = val;
      td.style.cssText = `padding:4px; border-top:1px solid var(--border); text-align:${alignNum ? "right" : "left"};${alignNum ? "" : " font-weight:600;"}`;
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }
  wrap.appendChild(table);
  return wrap;
}

// 리그별 우승·준우승 — tournamentHistory(champion/runner)를 리그 그룹으로 집계.
function renderLeagueTitlesBody(player) {
  const wrap = document.createElement("div");
  const tally = {};   // group -> { champion, runner }
  for (const r of (player.tournamentHistory ?? [])) {
    if (r.result !== "champion" && r.result !== "runner") continue;
    const g = leagueGroupOfTournament(r.tournamentKey);
    if (!g) continue;
    (tally[g] ??= { champion: 0, runner: 0 })[r.result]++;
  }
  const played = LEAGUE_GROUPS.filter(g => tally[g]);
  if (played.length === 0) {
    const none = document.createElement("div");
    none.className = "muted small";
    none.style.cssText = "padding:4px 2px; font-size:11px;";
    none.textContent = t("weekly.noTournamentsYet");
    wrap.appendChild(none);
    return wrap;
  }
  for (const g of played) {
    const row = document.createElement("div");
    row.style.cssText = "display:flex; justify-content:space-between; align-items:center; padding:5px 2px; border-bottom:1px solid var(--border); font-size:12px;";
    const name = document.createElement("span");
    name.style.fontWeight = "600";
    name.textContent = t("weekly.leagueGroup." + g);
    row.appendChild(name);
    const rec = document.createElement("span");
    const parts = [];
    if (tally[g].champion > 0) parts.push(`<span style="color:var(--good); font-weight:700;">${t("result.champion")} ×${tally[g].champion}</span>`);
    if (tally[g].runner > 0)   parts.push(`<span style="color:var(--accent-2); font-weight:700;">${t("result.runner")} ×${tally[g].runner}</span>`);
    rec.innerHTML = parts.join(" · ");
    row.appendChild(rec);
    wrap.appendChild(row);
  }
  return wrap;
}

// 시즌 수상 슬라이드 — 이번 시즌 수상 + 통산 수상 카운트
function renderAwardsBody(player, season) {
  const wrap = document.createElement("div");

  // 이번 시즌
  const seasonWon = season?.awardsThisSeason ?? [];
  if (seasonWon.length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted small";
    empty.style.padding = "4px 2px";
    empty.textContent = t("weekly.noAwards");
    wrap.appendChild(empty);
  } else {
    wrap.appendChild(eventCut("eventAward"));   // 시상 컷 (수상 있을 때)
    for (const key of seasonWon) {
      const row = document.createElement("div");
      row.style.cssText = "padding:7px 10px; background:var(--panel-2); border-left:3px solid var(--accent-2); border-radius:4px; margin-bottom:5px; font-weight:600; font-size:13px;";
      row.textContent = t("award." + key);
      wrap.appendChild(row);
    }
  }

  // 통산 수상 (이번 시즌 포함)
  const careerAwards = player.awards ?? [];
  if (careerAwards.length > 0) {
    const title = document.createElement("h3");
    title.style.cssText = "margin:12px 0 6px; font-size:11px; color:var(--muted); text-transform:uppercase; letter-spacing:0.5px;";
    title.textContent = t("weekly.careerAwardsTitle");
    wrap.appendChild(title);

    const counts = {};
    for (const a of careerAwards) counts[a.key] = (counts[a.key] ?? 0) + 1;
    const order = ["mvp", "twoWayMvp", "rookie", "battingTitle", "hrKing", "rbiKing", "kKing", "eraTitle"];
    const sortedKeys = Object.keys(counts).sort((a, b) => order.indexOf(a) - order.indexOf(b));
    for (const key of sortedKeys) {
      const row = document.createElement("div");
      row.style.cssText = "display:flex; justify-content:space-between; padding:4px 8px; font-size:12px; border-bottom:1px solid var(--border);";
      row.innerHTML = `<span>${t("award." + key)}</span><span style="font-weight:700; color:var(--accent-2)">×${counts[key]}</span>`;
      wrap.appendChild(row);
    }
  }

  // 리그별 우승·준우승 (시즌 종료 화면)
  const titles = document.createElement("h3");
  titles.style.cssText = "margin:12px 0 6px; font-size:11px; color:var(--muted); text-transform:uppercase; letter-spacing:0.5px;";
  titles.textContent = t("weekly.leagueTitlesTitle");
  wrap.appendChild(titles);
  wrap.appendChild(renderLeagueTitlesBody(player));

  return wrap;
}

function renderSeasonEnd(root, route) {
  clearActiveToasts();
  root.innerHTML = "";
  const { player, league } = state;
  const wrap = document.createElement("div");
  wrap.className = "stack";

  // 1) 시즌 종료 헤더 카드 — 제목 + 해당 시즌 1줄 요약
  const headerPanel = document.createElement("section");
  headerPanel.className = "panel";
  headerPanel.style.padding = "10px 12px";

  const h = document.createElement("h2");
  h.style.margin = "0 0 4px";
  h.style.fontSize = "15px";
  // 고교/대학은 "{grade}학년 시즌 종료", 프로·MLB 는 학년 개념이 없으니 "만N세 시즌 종료" (12학년 오표기 방지).
  const isAmateurEnd = player.stage === "high" || player.stage === "univ";
  h.textContent = isAmateurEnd
    ? t("weekly.seasonEndTitle", { grade: player.grade })
    : t("weekly.seasonEndTitlePro", { age: player.age });
  headerPanel.appendChild(h);

  const s = player.seasonStats;
  const ba = s.ab > 0 ? (s.h / s.ab).toFixed(3).replace(/^0/, "") : ".---";
  const era = s.ip > 0 ? ((s.er / s.ip) * 9).toFixed(2) : "-";
  const team = getPlayerTeam(league);
  const summary = document.createElement("div");
  summary.className = "muted small";
  summary.style.fontSize = "11px";
  summary.textContent = `${s.games} ${t("weekly.statG")} · ${t("weekly.statBa")} ${ba} · ${s.hr} ${t("weekly.statHr")} · ${t("weekly.statEra")} ${era}`
    + (team ? ` · ${t("weekly.teamRecordSummary", { w: team.record.w, l: team.record.l })}` : "");
  headerPanel.appendChild(summary);

  const careerPanel = document.createElement("section");
  careerPanel.className = "panel";
  careerPanel.style.padding = "10px 12px";
  const chTitle = document.createElement("h3");
  chTitle.style.cssText = "margin:0 0 6px; font-size:13px;";
  chTitle.textContent = t("weekly.careerHigh");
  careerPanel.appendChild(chTitle);
  careerPanel.appendChild(renderCareerHighGrid(player));

  const endGrid = document.createElement("div");
  endGrid.className = "season-end-grid";
  const endLeft = document.createElement("div");
  endLeft.className = "stack";
  const endRight = document.createElement("div");
  endRight.className = "stack";

  endLeft.appendChild(headerPanel);
  endLeft.appendChild(careerPanel);

  // 2) Tabbed Slides — 시즌 성적 / 시즌 수상 / 통산 기록 / 리그 순위 / 능력치
  const slides = [
    { title: t("weekly.seasonStatsTitle"),   render: () => renderSeasonBody(player) },
    { title: t("weekly.awardsTitle"),        render: () => renderAwardsBody(player, state.season) },
    { title: t("weekly.careerTotalsTitle"),  render: () => renderCareerTotalsBody(player) },
    { title: t("weekly.standingsTitle"),     render: () => renderStandingsBody(league) },
    { title: t("weekly.statsTitle"),         render: () => renderAttributesBody(player) },
  ];
  if (seasonEndCarouselIdx >= slides.length) seasonEndCarouselIdx = 0;
  endRight.appendChild(renderCarousel(slides, {
    get: () => seasonEndCarouselIdx,
    set: i => { seasonEndCarouselIdx = i; },
  }));

  // 3) 진행 버튼 분기
  const isGraduation = (player.stage === "high" && player.grade >= 3)
                     || (player.stage === "univ" && player.grade >= 4);
  if (!state.career?.ended && canReplaySeasonWithAd()) {
    const isKoEnd = getLocale() === "ko";
    const retryPanel = document.createElement("section");
    retryPanel.className = "panel";
    retryPanel.style.padding = "8px 10px";
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.id = "ad-season-retry-btn";
    retryBtn.className = "gold";
    retryBtn.style.cssText = "width:100%; padding:10px; font-size:13px; font-weight:800;";
    retryBtn.textContent = isKoEnd
      ? "📺 광고 보고 이번 시즌 다시 치르기 (커리어 1회)"
      : "📺 Ad: Replay This Season from Opening Day (1/Career)";
    retryBtn.addEventListener("click", async () => {
      retryBtn.disabled = true;
      retryBtn.textContent = t("weekly.adLoading");
      const ok = await showRewardedAd();
      if (ok) {
        const res = replaySeasonFromSnapshot();
        if (res.ok) {
          sfx("milestone");
          pushToast(
            isKoEnd ? "개막일로 돌아가 시즌을 다시 시작합니다!" : "Season reset to Opening Day!",
            "good"
          );
          saveGame();
          route("weekly");
          return;
        }
      }
      retryBtn.disabled = false;
      retryBtn.textContent = isKoEnd
        ? "📺 광고 보고 이번 시즌 다시 치르기 (커리어 1회)"
        : "📺 Ad: Replay This Season from Opening Day (1/Career)";
    });
    retryPanel.appendChild(retryBtn);
    endRight.appendChild(retryPanel);
  }
  if (state.career?.ended) {
    endLeft.appendChild(renderCareerEndedPanel(route));
  } else if (isGraduation) {
    endLeft.insertBefore(renderCareerPathPanel(route), careerPanel);
  } else {
    // "확인" 버튼 → 휴식기 모달.
    const btnPanel = document.createElement("section");
    btnPanel.className = "panel season-end-actions";

    // ☁️ 시즌 종료 마다 클라우드 저장 — 영구 백업. Google 로그인(비익명)일 때만 (익명은 기기 종속이라 동기화 불가).
    if (isSignedIn() && !isAnonymousUser()) {
      const cloudBtn = document.createElement("button");
      cloudBtn.type = "button";
      cloudBtn.textContent = t("cloud.saveBtn");
      cloudBtn.addEventListener("click", async () => {
        cloudBtn.disabled = true;
        cloudBtn.textContent = t("cloud.saving");
        saveGame();
        const r = await saveToCloud();
        cloudBtn.disabled = false;
        if (r.ok) {
          cloudBtn.textContent = t("cloud.saveSuccess");
          pushToast(t("cloud.saveSuccess"), "good");
        } else {
          cloudBtn.textContent = t("cloud.saveBtn");
          pushToast(t("cloud.saveFailed"), "bad");
        }
      });
      btnPanel.appendChild(cloudBtn);
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "primary";
    btn.textContent = t("common.confirm");
    btn.addEventListener("click", () => {
      clearActiveToasts();
      if (state.offseason?.selectedCategory === "intl_tournament") {
        showOffseasonModal(route);
        return;
      }
      const continueAfterSalary = () => {
        const fa = checkFreeAgency(state.player);
        if (fa) {
          showFreeAgencyModal(fa, route, () => showOffseasonModal(route));
          return;
        }
        const trade = maybeTradeOffer(state.player);
        if (trade) {
          if ((state.player.fame ?? 0) < TRADE_CONSENT_FAME) {
            applyTradeAccept(state.player, trade.fromTeam);
            pushToast(t("trade.autoResult", { team: trade.fromTeam }), "info");
            showOffseasonModal(route);
          } else {
            showTradeModal(trade, route, () => showOffseasonModal(route));
          }
          return;
        }
        showOffseasonModal(route);
      };
      const continueOffseason = () => {
        const isKo = getLocale() === "ko";
        if (!state.season.secDraftChecked) {
          state.season.secDraftChecked = true;
          const sec = checkBiennialSecondaryDraft(state.player, state.gameDate?.year, state.league);
          if (sec) {
            state.player.clubId = sec.toClubId;
            state.player.teamName = sec.toTeamName;
            state.player.pro2Seasons = 0;
            pushToast(
              isKo ? `2차 드래프트 지명! ${sec.toTeamName} 구단으로 이적` : `Rule 5 2nd Draft: Transferred to ${sec.toTeamName}`,
              "good"
            );
          }
        }
        const runSalaryStep = () => {
          const sal = evaluateAnnualSalary(state.player);
          if (!state.season.salaryResolved && sal.recommendedSalary > 0) {
            state.season.salaryResolved = true;
            showSalaryNegotiationModal(sal, route, continueAfterSalary);
            return;
          }
          continueAfterSalary();
        };
        if (!state.season.preFaChecked) {
          state.season.preFaChecked = true;
          const ext = offerPreFaMultiYearExtension(state.player, getClubById(state.player.clubId));
          if (ext) {
            showPreFaExtensionModal(ext, route, runSalaryStep);
            return;
          }
        }
        runSalaryStep();
      };
      const overseasElig = checkOverseasWindowEligibility(state.player);
      const kboReturnElig = checkKboReturnFaEligibility(state.player);
      if (overseasElig?.eligible || kboReturnElig?.eligible) {
        showOverseasAndReturnModal({
          overseasElig,
          kboReturnElig,
          route,
          onStay: continueOffseason,
        });
        return;
      }
      continueOffseason();
    });
    btnPanel.prepend(btn);

    // 은퇴 버튼 — 어느 시즌 종료에서도 가능. confirm 후 transitionToStage("retire") → 다음 렌더에서 careerEndedPanel.
    const retireBtn = document.createElement("button");
    retireBtn.type = "button";
    retireBtn.textContent = t("careerPath.retireLabel");
    retireBtn.style.opacity = "0.7";
    // 고교/대학에서는 은퇴 불가(프로 전용) — 회차·업적 파밍 방지.
    const canRetireHere = state.player?.stage !== "high" && state.player?.stage !== "univ";
    if (!canRetireHere) retireBtn.style.display = "none";
    retireBtn.addEventListener("click", () => {
      showConfirmModal({
        title: t("careerPath.retireLabel"),
        message: t("careerPath.confirmRetire"),
        danger: true,
        onConfirm: () => {
          transitionToStage("retire");
          route("weekly");
          showInterstitialAd();   // 은퇴 시점 전면 광고
        },
      });
    });
    if (canRetireHere) btnPanel.appendChild(retireBtn);

    endLeft.insertBefore(btnPanel, careerPanel);
  }

  endGrid.appendChild(endLeft);
  endGrid.appendChild(endRight);
  wrap.appendChild(endGrid);
  root.appendChild(wrap);
}

// ─── 연봉 협상 & 비FA 다년계약 모달 ────────────────────────────────
function showPreFaExtensionModal(offer, route, onDone) {
  state.paused = true;
  const isKo = getLocale() === "ko";
  const dialog = document.createElement("dialog");
  dialog.className = "nir-modal";
  dialog.dataset.modal = "preFa";
  dialog.dataset.noDismiss = "1";
  dialog.addEventListener("cancel", (e) => e.preventDefault());

  const h = document.createElement("h2");
  h.style.cssText = "margin:0 0 8px; color:var(--accent-2); font-size:16px;";
  h.textContent = isKo ? "비FA 다년계약 제안" : "Pre-FA Multi-Year Extension";
  dialog.appendChild(h);

  const p = document.createElement("p");
  p.className = "small";
  p.style.cssText = "margin:0 0 12px; line-height:1.45;";
  p.textContent = isKo
    ? `${offer.clubName} 구단이 FA 1년 전 ${offer.years}년 연봉 ${offer.annualSalaryManWon.toLocaleString()}만원(계약금 ${offer.signingBonusManWon.toLocaleString()}만원) 다년계약을 제시했습니다.`
    : `${offer.clubName} offered a ${offer.years}-year pre-FA extension (${offer.annualSalaryManWon.toLocaleString()} / yr).`;
  dialog.appendChild(p);

  const yesBtn = document.createElement("button");
  yesBtn.type = "button";
  yesBtn.className = "primary";
  yesBtn.style.cssText = "width:100%; padding:10px; margin-bottom:6px; font-weight:800;";
  yesBtn.textContent = isKo ? "5년 다년계약 체결" : "Sign 5-Year Extension";
  yesBtn.addEventListener("click", () => {
    acceptPreFaMultiYearExtension(state.player, offer);
    state.season.salaryResolved = true;
    sfx("good");
    pushToast(isKo ? "비FA 다년계약 체결!" : "Pre-FA Extension Signed!", "good");
    saveGame();
    if (dialog.open) dialog.close();
    dialog.remove();
    onDone?.();
  });

  const noBtn = document.createElement("button");
  noBtn.type = "button";
  noBtn.style.cssText = "width:100%; padding:9px;";
  noBtn.textContent = isKo ? "FA 시장 테스트 (단년 계약 진행)" : "Decline & Test FA";
  noBtn.addEventListener("click", () => {
    if (dialog.open) dialog.close();
    dialog.remove();
    onDone?.();
  });

  dialog.appendChild(yesBtn);
  dialog.appendChild(noBtn);
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
}

function showSalaryNegotiationModal(sal, route, onDone) {
  state.paused = true;
  const isKo = getLocale() === "ko";
  const unit = sal.currency === "USD_MAN" ? (isKo ? "만$" : "0K$") : (isKo ? "만원" : "0KW");

  const dialog = document.createElement("dialog");
  dialog.className = "nir-modal";
  dialog.dataset.modal = "salary";
  dialog.dataset.noDismiss = "1";
  dialog.addEventListener("cancel", (e) => e.preventDefault());

  const h = document.createElement("h2");
  h.style.cssText = "margin:0 0 6px; color:var(--accent-2); font-size:16px;";
  h.textContent = isKo ? "연봉 고과 평가 및 협상" : "Annual Salary Negotiation";
  dialog.appendChild(h);

  const agentRow = document.createElement("div");
  agentRow.className = "npc-dialogue-row";
  agentRow.appendChild(createNpcPortrait("agent", { size: 46, expressionKey: "normal" }));
  const agentMsg = document.createElement("div");
  agentMsg.className = "small";
  agentMsg.style.cssText = "flex:1; min-width:0; line-height:1.4;";
  agentMsg.textContent = isKo
    ? "구단 제시안이 도착했습니다. 협상 태도에 따라 연봉과 구단 신뢰도가 달라집니다."
    : "The club's annual offer is on the table. Your stance affects both salary and club trust.";
  agentRow.appendChild(agentMsg);
  dialog.appendChild(agentRow);

  const summary = document.createElement("div");
  summary.className = "small";
  summary.style.cssText = "margin:0 0 10px; padding:8px; border-radius:6px; background:var(--panel-2); border:1px solid var(--border); line-height:1.45;";
  const offerDisp = sal.isNpbDual
    ? formatDualOfferValue(sal.recommendedSalary, "npb", getLocale())
    : `${sal.recommendedSalary.toLocaleString()}${unit}`;
  summary.textContent = isKo
    ? `추정 시즌 WAR: ${sal.estimatedWar} · 구단 제시 기준액: ${offerDisp}`
    : `Est. WAR: ${sal.estimatedWar} · Club Base Offer: ${offerDisp}`;
  dialog.appendChild(summary);

  const optsWrap = document.createElement("div");
  optsWrap.className = "stack modal-options";
  optsWrap.style.gap = "6px";

  const resBox = document.createElement("div");
  resBox.hidden = true;
  resBox.style.cssText = "padding:10px; border-radius:8px; background:var(--panel-2); border:1px solid var(--border);";

  const stances = [
    { id: "humble_accept", ko: "구단 제시 수용 (×1.00 · 신뢰도 +8)", en: "Accept Offer (1.00x · Trust +8)" },
    { id: "data_counter", ko: "세이버 데이터 역제안 (×1.15 · 결렬위험 15%)", en: "Data Counteroffer (1.15x · 15% Holdout)" },
    { id: "hardball_agent", ko: "에이전트 강경 협상 (×1.32 · 결렬위험 35%)", en: "Hardball Agent (1.32x · 35% Holdout)" },
  ];

  for (const st of stances) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.salaryStance = st.id;
    b.style.cssText = "text-align:left; padding:9px 10px; font-weight:700;";
    b.textContent = isKo ? st.ko : st.en;
    b.addEventListener("click", () => {
      const neg = resolveSalaryNegotiation(state.player, st.id, sal.recommendedSalary);
      sfx(neg.failed ? "out" : "good");
      optsWrap.hidden = true;
      resBox.hidden = false;
      resBox.innerHTML = `<div style="font-weight:800; color:${neg.failed ? "var(--warn)" : "var(--good)"}">${
        isKo
          ? (neg.failed ? `협상 난항 후 조정 타결: ${neg.agreedSalary.toLocaleString()}${unit}` : `계약 타결: ${neg.agreedSalary.toLocaleString()}${unit}`)
          : (neg.failed ? `Adjusted Deal: ${neg.agreedSalary.toLocaleString()} ${unit}` : `Agreed: ${neg.agreedSalary.toLocaleString()} ${unit}`)
      }</div><div class="small muted" style="margin-top:4px">${
        isKo ? `구단 신뢰도 변화: ${neg.trustDelta >= 0 ? `+${neg.trustDelta}` : neg.trustDelta}` : `Trust Delta: ${neg.trustDelta}`
      }</div>`;

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "primary";
      nextBtn.style.cssText = "width:100%; margin-top:8px;";
      nextBtn.textContent = isKo ? "계속" : "Continue";
      nextBtn.addEventListener("click", () => {
        if (dialog.open) dialog.close("done");
        dialog.remove();
        saveGame();
        onDone?.();
      });
      resBox.appendChild(nextBtn);
    });
    optsWrap.appendChild(b);
  }

  dialog.appendChild(optsWrap);
  dialog.appendChild(resBox);
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
}

// ─── FA 모달 ──────────────────────────────────────────────────────
// 프로/MLB 계약 4년 만료 후 시즌 종료 시점에 호출.
// 선택지: 잔류 (4년 재계약, +5 fame) / 오퍼 중 하나 수락 (이적, +12 fame, 팀 변경).
function showFreeAgencyModal(fa, route, onClose) {
  state.paused = true;
  saveGame();

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.maxWidth = "360px";

  const h = document.createElement("h2");
  h.textContent = t("fa.title");
  dialog.appendChild(h);

  dialog.appendChild(eventCut("eventFa"));   // FA 계약 컷

  const desc = document.createElement("p");
  desc.className = "muted small";
  desc.style.cssText = "margin:0 0 12px; line-height:1.5;";
  desc.textContent = t("fa.desc", { team: state.player.teamName });
  dialog.appendChild(desc);

  function finish() {
    state.paused = false;
    saveGame();
    backdrop.remove();
    onClose?.();
  }

  // 잔류 버튼
  const stayBtn = document.createElement("button");
  stayBtn.style.cssText = "width:100%; padding:10px; margin-bottom:6px; font-weight:700;";
  stayBtn.textContent = t("fa.btnStay", { team: state.player.teamName });
  stayBtn.addEventListener("click", e => {
    e.preventDefault();
    showConfirmModal({
      title: t("fa.title"),
      message: t("fa.confirmStay", { team: state.player.teamName }),
      onConfirm: () => {
        applyFreeAgencyDecision(state.player, "stay");
        pushToast(t("fa.stayResult", { team: state.player.teamName }), "good");
        finish();
      },
    });
  });
  dialog.appendChild(stayBtn);

  if (fa.preFaExtension) {
    const isKo = getLocale() === "ko";
    const extBtn = document.createElement("button");
    extBtn.className = "gold";
    extBtn.style.cssText = "width:100%; padding:9px; margin-bottom:6px; font-weight:700;";
    extBtn.textContent = isKo
      ? `${fa.preFaExtension.years}년 장기 연장 (${fa.preFaExtension.annualSalaryManWon.toLocaleString()}만원)`
      : `${fa.preFaExtension.years}Y Extension (${fa.preFaExtension.annualSalaryManWon.toLocaleString()})`;
    extBtn.addEventListener("click", () => {
      acceptPreFaMultiYearExtension(state.player, fa.preFaExtension);
      state.player._faJustResolved = true;
      pushToast(isKo ? "장기 연장 계약 체결!" : "Extension Signed!", "good");
      finish();
    });
    dialog.appendChild(extBtn);
  }

  // 오퍼 리스트
  if (fa.offers && fa.offers.length > 0) {
    const offerHeader = document.createElement("div");
    offerHeader.style.cssText = "margin-top:8px; font-size:11px; color:var(--muted); font-weight:700;";
    offerHeader.textContent = t("fa.offersTitle");
    dialog.appendChild(offerHeader);
    for (const offer of fa.offers) {
      const btn = document.createElement("button");
      btn.className = "primary";
      btn.style.cssText = "width:100%; padding:10px; margin-top:4px; font-weight:700;";
      btn.textContent = t("fa.btnLeave", { team: offer.name });
      btn.addEventListener("click", e => {
        e.preventDefault();
        showConfirmModal({
          title: t("fa.title"),
          message: t("fa.confirmLeave", { team: offer.name }),
          onConfirm: () => {
            const res = applyFreeAgencyDecision(state.player, "leave", offer.name);
            pushToast(t("fa.leaveResult", { team: res.teamName }), "good");
            finish();
          },
        });
      });
      dialog.appendChild(btn);
    }
  } else {
    const noOffers = document.createElement("div");
    noOffers.className = "muted small";
    noOffers.style.cssText = "margin-top:8px; font-size:11px;";
    noOffers.textContent = t("fa.noOffers");
    dialog.appendChild(noOffers);
  }

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
}

// ─── 트레이드 모달 ────────────────────────────────────────────────
// 휴식기 진입 시 8% 확률로 발동 (FA 자격 없을 때만). 수락 시 새 팀 + 계약 인수.
function showTradeModal(trade, route, onClose) {
  state.paused = true;
  saveGame();

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.maxWidth = "360px";

  const h = document.createElement("h2");
  h.textContent = t("trade.title");
  dialog.appendChild(h);

  dialog.appendChild(eventCut("eventTrade"));   // 트레이드 컷

  const desc = document.createElement("p");
  desc.className = "muted small";
  desc.style.cssText = "margin:0 0 14px; line-height:1.5;";
  desc.textContent = t("trade.desc", {
    fromTeam: trade.fromTeam,
    currentTeam: state.player.teamName,
    years: trade.yearsLeft,
  });
  dialog.appendChild(desc);

  function finish() {
    state.paused = false;
    saveGame();
    backdrop.remove();
    onClose?.();
  }

  const acceptBtn = document.createElement("button");
  acceptBtn.className = "primary";
  acceptBtn.style.cssText = "width:100%; padding:10px; margin-bottom:6px; font-weight:700;";
  acceptBtn.textContent = t("trade.btnAccept", { team: trade.fromTeam });
  acceptBtn.addEventListener("click", e => {
    e.preventDefault();
    showConfirmModal({
      title: t("trade.title"),
      message: t("trade.confirmAccept", { team: trade.fromTeam }),
      onConfirm: () => {
        applyTradeAccept(state.player, trade.fromTeam);
        pushToast(t("trade.acceptResult", { team: trade.fromTeam }), "good");
        finish();
      },
    });
  });
  dialog.appendChild(acceptBtn);

  const declineBtn = document.createElement("button");
  declineBtn.style.cssText = "width:100%; padding:10px; font-weight:700;";
  declineBtn.textContent = t("trade.btnDecline");
  declineBtn.addEventListener("click", e => {
    e.preventDefault();
    pushToast(t("trade.declineResult"), "info");
    finish();
  });
  dialog.appendChild(declineBtn);

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
}

// ─── 콜업 모달 ────────────────────────────────────────────────────
// 시즌 종료 후 콜업(승격) 직후 표시 — 이전엔 로그만이라 모르고 지나감.
function showPromotionModal(toStage) {
  state.paused = true;
  saveGame();
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.maxWidth = "340px";

  const h = document.createElement("h2");
  h.style.color = "var(--good)";
  h.textContent = t("promotion.title");
  dialog.appendChild(h);

  const p = document.createElement("p");
  p.className = "muted small";
  p.style.cssText = "margin:0 0 14px; line-height:1.5;";
  p.textContent = t("promotion.desc", { stage: t("stage." + toStage), team: state.player.teamName });
  dialog.appendChild(p);

  const btn = document.createElement("button");
  btn.className = "primary";
  btn.style.cssText = "width:100%; padding:11px; font-weight:700;";
  btn.textContent = t("common.confirm");
  btn.addEventListener("click", () => { state.paused = false; saveGame(); backdrop.remove(); });
  dialog.appendChild(btn);
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
}

// ─── 강등 모달 ────────────────────────────────────────────────────
// 노쇠 등으로 한 단계 강등된 직후 표시 (이미 하위 단계로 전이됨).
// [계속] = 강등 수용하고 하위 단계에서 진행 / [은퇴] = 커리어 종료.
function showDemotionModal(fromStage, toStage, route) {
  state.paused = true;
  saveGame();

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.maxWidth = "360px";

  const h = document.createElement("h2");
  h.textContent = t("demotion.title");
  dialog.appendChild(h);

  dialog.appendChild(eventCut("eventDemote"));   // 강등 컷

  const desc = document.createElement("p");
  desc.className = "muted small";
  desc.style.cssText = "margin:0 0 14px; line-height:1.5;";
  desc.textContent = t("demotion.desc", {
    from: t("stage." + fromStage),
    to: t("stage." + toStage),
    team: state.player.teamName,
  });
  dialog.appendChild(desc);

  const continueBtn = document.createElement("button");
  continueBtn.className = "primary";
  continueBtn.style.cssText = "width:100%; padding:10px; margin-bottom:6px; font-weight:700;";
  continueBtn.textContent = t("demotion.btnContinue");
  continueBtn.addEventListener("click", e => {
    e.preventDefault();
    state.paused = false;
    saveGame();
    backdrop.remove();
    route("weekly");
  });
  dialog.appendChild(continueBtn);

  const retireBtn = document.createElement("button");
  retireBtn.className = "danger";
  retireBtn.style.cssText = "width:100%; padding:10px; font-weight:700;";
  retireBtn.textContent = t("demotion.btnRetire");
  retireBtn.addEventListener("click", e => {
    e.preventDefault();
    showConfirmModal({
      title: t("demotion.btnRetire"),
      message: t("careerPath.confirmRetire"),
      danger: true,
      onConfirm: () => {
        transitionToStage("retire");
        deleteSave();
        backdrop.remove();
        route("weekly");
        showInterstitialAd();   // 은퇴 시점 전면 광고
      },
    });
  });
  dialog.appendChild(retireBtn);

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
}

// ─── 휴식기 모달 ──────────────────────────────────────────────────
// 시즌 종료 후 "확인" 클릭 시 띄움. 내부에서 카테고리 → 이벤트 → 결과 phase 진행.
// "다음 연차 진행하기" 클릭 시 모달 닫고 다음 시즌으로.
// 투구 관련 휴식기 이벤트는 마운드 투구 일러스트를 쓴다.
const PITCHING_OFFSEASON_EVENTS = new Set(["mad_scientist_pitch", "secret_pitch", "mentor_pitcher"]);

function showOffseasonModal(route) {
  if (document.querySelector("[data-modal='offseason']")) return;
  try { const im = new Image(); im.src = "assets/img/event-training.webp"; } catch (_) {}
  if (!state.offseason) {
    state.offseason = {
      selectedCategory: null,
      baseChanges: null,
      eventKey: null,
      decided: false,
      outcomeKind: null,
      eventChanges: null,
    };
    saveGame();
  }
  if (state.offseason.selectedCategory == null && state.player.pendingTournament) {
    selectOffseasonCategory("intl_tournament");
  }

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.dataset.modal = "offseason";

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.position = "relative";
  dialog.style.maxWidth = "360px";

  function rerender() {
    dialog.replaceChildren(...dialog.querySelectorAll(".modal-close"));
    const off = state.offseason;
    if (off.selectedCategory == null) {
      buildOffseasonPickPhase(dialog, rerender);
    } else if (off.decided === false) {
      buildOffseasonProposalPhase(dialog, rerender);
    } else {
      buildOffseasonResultPhase(dialog, rerender, () => {
        // "다음 연차 진행하기" — autoMode 는 이전 시즌 설정 그대로 유지
        advanceToNextSeason();
        // 군 입대 트리거 — pro1/pro2, 만 27세, 미완료. 면제면 토스트 후 false.
        // ageUp 은 transitionAfterSeason 안에서가 아니라 advanceToNextSeason 안에서 일어남.
        const needsMilitary = checkMilitaryTrigger(state.player);
        const proceedAfterMilitary = () => {
          const tr = transitionAfterSeason();
          state.offseason = null;
          saveGame();
          backdrop.remove();
          route("weekly");
          // 콜업 시 — 안내 모달 (이전엔 로그만이라 모르고 지나감).
          if (tr?.promoted) showPromotionModal(tr.toStage);
          // 강등 시 — 안내 + 은퇴 선택 모달 (이미 하위 단계로 전이된 상태).
          if (tr?.demoted) showDemotionModal(tr.fromStage, tr.toStage, route);
          // 시즌 전환 광고는 advanceToNextSeason() 안에서 자동 호출됨 (systems/week.js).
        };
        if (needsMilitary) {
          openMilitaryModal(state.player, proceedAfterMilitary);
        } else {
          proceedAfterMilitary();
        }
      });
    }
  }

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
  rerender();
}

function selectOffseasonCategory(key) {
  const { baseChanges, eventKey } = applyCategoryAndPickEvent(state.player, key);
  Object.assign(state.offseason, { selectedCategory: key, baseChanges, eventKey, decided: false });
  saveGame();
}

function buildOffseasonPickPhase(dialog, rerender) {
  const h = document.createElement("h2");
  // 아마추어(고교/대학)는 "{grade}학년 종료", 프로/MLB 는 학년 개념이 없으므로 "만N세 시즌 종료".
  const isAmateur = state.player.stage === "high" || state.player.stage === "univ";
  h.textContent = isAmateur
    ? t("offseason.title", { grade: state.player.grade })
    : t("offseason.titlePro", { age: state.player.age });
  dialog.appendChild(h);

  const hint = document.createElement("p");
  hint.className = "muted small";
  hint.style.margin = "0 0 12px";
  hint.textContent = t("offseason.pickHint");
  dialog.appendChild(hint);

  const accents = {
    intense:        "var(--bad)",
    camp:           "var(--accent-2)",
    regular:        "var(--accent)",
    rest:           "var(--good)",
    youth_worldcup: "var(--accent-2)",
  };
  for (const key of getAvailableCategories(state.player)) {
    const accent = accents[key] ?? "var(--accent)";
    const card = document.createElement("button");
    card.type = "button";
    card.style.display = "block";
    card.style.width = "100%";
    card.style.textAlign = "left";
    card.style.background = "var(--panel-2)";
    card.style.border = "1px solid var(--border)";
    card.style.borderLeft = `3px solid ${accent}`;
    card.style.borderRadius = "8px";
    card.style.padding = "10px";
    card.style.marginBottom = "6px";
    card.style.cursor = "pointer";

    const lbl = document.createElement("div");
    lbl.style.fontWeight = "700";
    lbl.style.fontSize = "13px";
    lbl.style.color = accent;
    lbl.textContent = t("offseason." + key + ".label");
    const desc = document.createElement("div");
    desc.className = "muted small";
    desc.style.marginTop = "3px";
    desc.style.fontSize = "11px";
    desc.textContent = t("offseason." + key + ".desc");
    card.appendChild(lbl);
    card.appendChild(desc);

    card.addEventListener("click", () => {
      selectOffseasonCategory(key);
      rerender();
    });
    dialog.appendChild(card);
  }
}

function completeOffseasonEvent(off, bracket) {
  const { outcomeKind, changes } = applyEventChoice(state.player, off.eventKey, bracket?.outcomeKind ?? null);
  Object.assign(off, { decided: true, outcomeKind, eventChanges: changes, bracket });
  saveGame();
}

function playOffseasonTournament(dialog, rerender, off) {
  const tournamentKey = getIntlTournamentKey(off.eventKey);
  const bracket = off.bracket ?? simulateIntlBracket(state.player, { tournamentKey, stopBeforeFinal: true });
  if (!bracket?.awaitingFinal) {
    completeOffseasonEvent(off, bracket);
    rerender();
    return;
  }

  const backdrop = dialog.parentElement;
  const needsCheckpoint = !off.finalGame || !bracket.finalOpponent;
  const finalGame = simulateIntlFinal(state.player, { tournamentKey, bracket, savedGame: off.finalGame });
  function finish(result) {
    if (state.offseason !== off || off.decided) return;
    if (result && result.home.score === result.away.score) {
      off.finalReplay = true;
      saveGame();
      rerender();
      return;
    }
    mergeLiveGameStatsOnce(state.player, result);
    delete off.finalGame;
    delete off.finalReplay;
    delete backdrop.dataset.tension;
    completeOffseasonEvent(off, finishIntlBracket(bracket, result));
    rerender();
  }

  if (!finalGame || state.settings?.skipFinalsModal) {
    finish(finalGame);
    return;
  }
  if (needsCheckpoint) {
    // 결승 진행 중 다시 열어도 같은 라운드와 경기 데이터로 재생한다.
    off.bracket = bracket;
    off.finalGame = finalGame;
    saveGame();
  }
  if (off.finalReplay) {
    const note = document.createElement("p");
    note.className = "muted small";
    note.textContent = t("seasonEvent.intlFinalReplay");
    dialog.appendChild(note);
  }
  const tournament = t("seasonEvent." + tournamentKey + "Title");
  backdrop.dataset.tension = "1";
  dialog.appendChild(renderRoleLine(state.player, gameParticipation(state.player, null, null, finalGame)));
  playLiveGame(dialog, finalGame, {
    titleText: t("weekly.finalLiveTitle", { tournament }),
    onComplete: finish,
  });
}

function buildOffseasonProposalPhase(dialog, rerender) {
  const off = state.offseason;
  const evKey = off.eventKey;
  if (off.selectedCategory === "intl_tournament") {
    playOffseasonTournament(dialog, rerender, off);
    return;
  }

  const h = document.createElement("h2");
  h.textContent = t("offseason.proposalTitle");
  dialog.appendChild(h);

  const evBox = document.createElement("div");
  evBox.style.background = "var(--panel-2)";
  evBox.style.border = "1px solid var(--accent-2)";
  evBox.style.borderRadius = "8px";
  evBox.style.padding = "10px";
  evBox.style.marginBottom = "12px";
  const evLbl = document.createElement("div");
  evLbl.style.fontWeight = "700";
  evLbl.style.fontSize = "14px";
  evLbl.style.color = "var(--accent-2)";
  evLbl.textContent = t("offseason.event." + evKey + ".label");
  const evDesc = document.createElement("div");
  evDesc.className = "muted small";
  evDesc.style.marginTop = "5px";
  evDesc.style.lineHeight = "1.4";
  evDesc.textContent = t("offseason.event." + evKey + ".desc");
  evBox.appendChild(evLbl);
  evBox.appendChild(evDesc);
  dialog.appendChild(evBox);

  const btnRow = document.createElement("div");
  btnRow.style.display = "grid";
  btnRow.style.gridTemplateColumns = "1fr 1fr";
  btnRow.style.gap = "6px";

  const yesBtn = document.createElement("button");
  yesBtn.type = "button";
  yesBtn.className = "primary";
  yesBtn.textContent = t("offseason.btnYes");
  yesBtn.style.padding = "10px";
  yesBtn.style.fontSize = "13px";
  yesBtn.addEventListener("click", () => {
    // 청소년 세계대회 등 토너먼트 이벤트는 실제 브래킷 시뮬로 결과 결정.
    const bracket = isTournamentEvent(evKey)
      ? simulateIntlBracket(state.player, { tournamentKey: getIntlTournamentKey(evKey) })
      : null;
    completeOffseasonEvent(off, bracket);
    rerender();
  });

  const noBtn = document.createElement("button");
  noBtn.type = "button";
  noBtn.textContent = t("offseason.btnNo");
  noBtn.style.padding = "10px";
  noBtn.style.fontSize = "13px";
  noBtn.addEventListener("click", () => {
    state.offseason.decided = "skipped";
    state.offseason.eventChanges = [];
    saveGame();
    rerender();
  });

  btnRow.appendChild(yesBtn);
  btnRow.appendChild(noBtn);
  dialog.appendChild(btnRow);
}

function buildOffseasonResultPhase(dialog, rerender, onContinue) {
  const off = state.offseason;

  const h = document.createElement("h2");
  h.textContent = t("offseason.summary");
  dialog.appendChild(h);

  const choice = document.createElement("div");
  choice.className = "muted small";
  choice.style.margin = "0 0 8px";
  choice.style.fontSize = "11px";
  choice.textContent = t("offseason." + off.selectedCategory + ".label")
    + (off.eventKey ? `  ·  ${t("offseason.event." + off.eventKey + ".label")}` : "");
  dialog.appendChild(choice);

  // 특훈/전지훈련 컷
  if (off.selectedCategory === "intense" || off.selectedCategory === "camp") {
    dialog.appendChild(eventCut(PITCHING_OFFSEASON_EVENTS.has(off.eventKey) ? "eventPitching" : "eventTraining"));
  }

  if (off.decided === true && off.eventKey) {
    const out = off.outcomeKind;
    const color = out === "great" ? "var(--good)" : out === "bad" ? "var(--bad)" : "var(--muted)";

    const evBox = document.createElement("div");
    evBox.style.background = "var(--panel-2)";
    evBox.style.border = "1px solid var(--border)";
    evBox.style.borderLeft = `3px solid ${color}`;
    evBox.style.borderRadius = "6px";
    evBox.style.padding = "8px 10px";
    evBox.style.marginBottom = "10px";

    const outLine = document.createElement("div");
    outLine.style.fontWeight = "700";
    outLine.style.fontSize = "13px";
    outLine.style.color = color;
    const placement = off.selectedCategory === "intl_tournament"
      ? off.bracket?.placement ?? { great: "gold", ok: "medal", bad: "none" }[out]
      : null;
    if (placement === "none") {
      const round = off.bracket?.rounds?.at(-1)?.round;
      outLine.textContent = round
        ? t("offseason.intlOutcome.none", { round: t("seasonEvent.round." + round) })
        : t("offseason.intlOutcome.noneUnknown");
    } else {
      outLine.textContent = placement ? t("offseason.intlOutcome." + placement) : t("offseason.outcome." + out);
    }
    evBox.appendChild(outLine);

    const flavorLine = document.createElement("div");
    flavorLine.style.marginTop = "4px";
    flavorLine.style.fontSize = "12px";
    flavorLine.style.lineHeight = "1.4";
    const flavor = off.eventKey === "asian_games_run" && (placement === "silver" || placement === "bronze")
      ? placement
      : out;
    flavorLine.textContent = t("offseason.event." + off.eventKey + "." + flavor);
    evBox.appendChild(flavorLine);

    dialog.appendChild(evBox);
  } else if (off.decided === "skipped") {
    const skip = document.createElement("div");
    skip.className = "muted small";
    skip.style.marginBottom = "10px";
    skip.style.fontSize = "12px";
    skip.textContent = t("offseason.skipped");
    dialog.appendChild(skip);
  }

  // 국제대회 브래킷 결과 — 라운드별 스코어 + 메달.
  if (off.bracket && Array.isArray(off.bracket.rounds)) {
    const b = off.bracket;
    const medalColor = { gold: "#854d0e", silver: "#475569", bronze: "#92400e" }[b.placement] ?? "var(--muted)";
    const card = document.createElement("div");
    card.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:8px 10px; margin-bottom:10px;";
    const medal = document.createElement("div");
    medal.style.cssText = `font-weight:700; font-size:13px; margin-bottom:5px; color:${medalColor};`;
    medal.textContent = t("seasonEvent.medal." + b.placement);
    card.appendChild(medal);
    for (const r of b.rounds) {
      const row = document.createElement("div");
      row.style.cssText = "display:flex; justify-content:space-between; gap:6px; font-size:11px; padding:2px 0;";
      const name = document.createElement("span");
      name.className = "muted";
      name.textContent = t("seasonEvent.round." + r.round);
      if (r.opponentId) name.textContent += ` · ${t("seasonEvent.intlNation." + r.opponentId)}`;
      const score = document.createElement("span");
      score.style.cssText = `white-space:nowrap; font-weight:700; color:${r.won ? "var(--good)" : "var(--bad)"};`;
      score.textContent = `${r.my}-${r.opp} ${t("seasonEvent.round." + (r.won ? "win" : "loss"))}`;
      row.appendChild(name);
      row.appendChild(score);
      card.appendChild(row);
    }
    dialog.appendChild(card);
  }

  // Sum the applied changes at their stored precision to avoid floating-point display artifacts.
  const byStat = new Map();
  for (const { group, stat, delta } of [...(off.baseChanges ?? []), ...(off.eventChanges ?? [])]) {
    const key = `${group}:${stat}`;
    const change = byStat.get(key) ?? { group, stat, hundredths: 0 };
    change.hundredths += Math.round(delta * 100);
    byStat.set(key, change);
  }
  const allChanges = [...byStat.values()].filter(change => change.hundredths !== 0);
  if (allChanges.length === 0) {
    const none = document.createElement("div");
    none.className = "muted small";
    none.style.fontSize = "12px";
    none.textContent = t("offseason.noChange");
    dialog.appendChild(none);
  } else {
    const changesWrap = document.createElement("div");
    changesWrap.className = "offseason-changes";
    for (const { group, stat, hundredths } of allChanges) {
      changesWrap.appendChild(renderChangeRow({ group, stat, delta: hundredths / 100 }));
    }
    dialog.appendChild(changesWrap);
  }

  const btn = document.createElement("button");
  btn.className = "primary";
  btn.textContent = t("offseason.btnContinue");
  btn.style.width = "100%";
  btn.style.padding = "12px";
  btn.style.marginTop = "12px";
  btn.style.fontWeight = "700";
  btn.addEventListener("click", e => {
    e.preventDefault();
    onContinue();
  });
  dialog.appendChild(btn);
}

function renderCareerEndedPanel(route) {
  clearActiveToasts();
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "14px";

  // 명예의 전당 헌액 판정 — careerStats + championships + awards + milestones 종합 점수
  const { computeHallOfFameScore, hofRank } = state._hofImport ?? {};
  // 모듈 import 는 파일 상단에서 처리하므로 직접 호출.
  const hof = _computeHofForState();
  const rank = _hofRank(hof.total);

  // 회귀 점수 적립 — 동일 커리어(careerId) 1회만 적립 + 활성 세이브 정리로 F5 무한 적립 차단.
  if (!state.regression) loadRegressionMeta();
  let retiredRes = null;
  const challMult = state.player.challengeThemeId ? Number(state.player.challengeBonusMult ?? 1.25) : 1;
  const effectiveHofTotal = Math.round((hof.total ?? 0) * challMult);
  if (!state.player.regressionScored && !hasScoredCareer(state.player.careerId)) {
    recordRun(effectiveHofTotal, state.player.careerId);
    retiredRes = inductClubRetiredNumber(state.player, state.player.careerHistory, state.regression, { hofScore: hof.total });
    if (retiredRes?.inducted && !retiredRes.duplicate) {
      if (retiredRes.bonusPts > 0) addBalance(retiredRes.bonusPts);
      saveRegressionMeta();
    }
    evaluateMetaAchievements(state.regression, state.player, state.season);
    state.player.regressionScored = true;
    // 명예의 전당 헌액 시 회귀 도전과제 해금. rank === "hof" 만 (300+ 점수).
    if (rank === "hof") {
      if (unlockItem("hof_inducted")) {
        pushToast(t("regression.unlocked", { name: t("unlock.hof_inducted") }), "good");
      }
    }
  }
  archiveRetiredLegendCard(state.player, effectiveHofTotal, state.regression);
  deleteSave();

  const title = document.createElement("h3");
  title.style.cssText = "margin:0 0 8px; font-size:15px; color:var(--accent-2);";
  title.textContent = t("hof." + rank + "Title");
  panel.appendChild(title);

  // 명예의 전당 헌액(hof)이면 헌액 컷, 그 외 등급은 일반 은퇴 컷.
  panel.appendChild(eventCut(rank === "hof" ? "eventHof" : "eventRetire"));

  const desc = document.createElement("div");
  desc.className = "muted small";
  desc.style.cssText = "margin-bottom:10px; font-size:11px; line-height:1.5;";
  desc.textContent = t("hof." + rank + "Desc", { score: hof.total, name: state.player.name });
  panel.appendChild(desc);

  // 점수 breakdown — 큰 항목만 노출 (>0)
  const breakdownBox = document.createElement("div");
  breakdownBox.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:8px; margin-bottom:10px; font-size:11px;";
  const breakdownTitle = document.createElement("div");
  breakdownTitle.style.cssText = "font-weight:700; margin-bottom:4px; color:var(--accent-2);";
  breakdownTitle.textContent = t("hof.breakdownTitle", { score: hof.total });
  breakdownBox.appendChild(breakdownTitle);
  for (const [k, v] of Object.entries(hof.breakdown)) {
    if (!v) continue;
    const row = document.createElement("div");
    row.style.cssText = "display:flex; justify-content:space-between; padding:2px 0;";
    row.innerHTML = `<span class="muted">${t("hof.cat." + k)}</span><span style="font-weight:700">+${v}</span>`;
    breakdownBox.appendChild(row);
  }
  panel.appendChild(breakdownBox);

  // 회귀 점수 + 누적 잔액 박스
  const regressionBox = document.createElement("div");
  regressionBox.style.cssText = "background:var(--panel-2); border:1px solid var(--accent); border-radius:6px; padding:10px; margin-bottom:10px; font-size:12px; text-align:center;";
  const earnLine = document.createElement("div");
  earnLine.style.cssText = "font-weight:700; color:var(--accent); margin-bottom:4px;";
  earnLine.textContent = t("regression.scoreEarned", { score: effectiveHofTotal });
  regressionBox.appendChild(earnLine);
  const balLine = document.createElement("div");
  balLine.className = "muted small";
  balLine.style.cssText = "font-size:11px;";
  balLine.textContent = t("regression.runBalance", { balance: state.regression?.balance ?? 0 });
  regressionBox.appendChild(balLine);

  const isKoEnded = getLocale() === "ko";
  if (effectiveHofTotal > 0) {
    const remDoubles = getRemainingDailyAdDoubles();
    const alreadyDoubled = hasDoubledCareerRp(state.player.careerId);
    const dblBtn = document.createElement("button");
    dblBtn.type = "button";
    dblBtn.id = "ad-double-rp-btn";
    dblBtn.className = "gold";
    dblBtn.style.cssText = "width:100%; margin-top:8px; padding:9px; font-size:12.5px; font-weight:800;";
    if (alreadyDoubled) {
      dblBtn.disabled = true;
      dblBtn.textContent = isKoEnded ? `✅ 회귀 포인트 2배 지급 완료 (+${effectiveHofTotal} RP)` : `✅ 2x Rebirth Points Claimed (+${effectiveHofTotal} RP)`;
    } else if (remDoubles <= 0) {
      dblBtn.disabled = true;
      dblBtn.textContent = isKoEnded ? `오늘 2배 보상 소진 (0/${MAX_DAILY_AD_RP_DOUBLE})` : `Daily 2x Limit Reached (0/${MAX_DAILY_AD_RP_DOUBLE})`;
    } else {
      dblBtn.textContent = isKoEnded
        ? `📺 광고 보고 회귀 포인트 ×2 (+${effectiveHofTotal} RP · 오늘 ${remDoubles}/${MAX_DAILY_AD_RP_DOUBLE})`
        : `📺 Ad: 2x Rebirth Points (+${effectiveHofTotal} RP · ${remDoubles}/${MAX_DAILY_AD_RP_DOUBLE} today)`;
      dblBtn.addEventListener("click", async () => {
        dblBtn.disabled = true;
        dblBtn.textContent = t("weekly.adLoading");
        const ok = await showRewardedAd();
        if (ok) {
          const claim = claimCareerAdDoubleBonus(state.player.careerId, effectiveHofTotal);
          if (claim.ok) {
            earnLine.textContent = t("regression.scoreEarned", { score: effectiveHofTotal * 2 });
            balLine.textContent = t("regression.runBalance", { balance: claim.balance });
            shareSummary.earnedRebirthPts = effectiveHofTotal * 2 + (retiredRes?.bonusPts ?? 0);
            renderRetirementShareCard(shareCanvas, shareSummary, pal || {}, getLocale());
            sfx("milestone");
            pushToast(
              isKoEnded
                ? `회귀 포인트 2배 보너스 +${claim.bonusAdded} RP 지급! (오늘 남음 ${claim.remainingToday}/${MAX_DAILY_AD_RP_DOUBLE})`
                : `2x Rebirth Bonus +${claim.bonusAdded} RP! (${claim.remainingToday}/${MAX_DAILY_AD_RP_DOUBLE} left today)`,
              "good"
            );
            dblBtn.textContent = isKoEnded
              ? `✅ 회귀 포인트 2배 지급 완료 (+${claim.bonusAdded} RP)`
              : `✅ 2x Rebirth Points Claimed (+${claim.bonusAdded} RP)`;
            return;
          }
        }
        dblBtn.disabled = false;
        dblBtn.textContent = isKoEnded
          ? `📺 광고 보고 회귀 포인트 ×2 (+${effectiveHofTotal} RP · 오늘 ${remDoubles}/${MAX_DAILY_AD_RP_DOUBLE})`
          : `📺 Ad: 2x Rebirth Points (+${effectiveHofTotal} RP · ${remDoubles}/${MAX_DAILY_AD_RP_DOUBLE} today)`;
      });
    }
    regressionBox.appendChild(dblBtn);
  }
  panel.appendChild(regressionBox);

  // V2: Club Retired Number Plaque + 1200x630 Share Card preview & PNG export
  if (state.player.isRetiredNumberInducted || retiredRes?.inducted) {
    const plaqueBadge = document.createElement("div");
    plaqueBadge.className = "panel";
    plaqueBadge.style.cssText = "border:2px solid #facc15; background:rgba(250,204,21,0.12); padding:8px; margin-bottom:10px; text-align:center; font-weight:800; color:#fde047; display:flex; align-items:center; justify-content:center; gap:8px;";
    const plaqueIcon = document.createElement("img");
    plaqueIcon.className = "pixel-canvas";
    plaqueIcon.width = 24;
    plaqueIcon.height = 24;
    plaqueIcon.alt = "";
    plaqueIcon.src = getIconAsset("honor_retired_plaque");
    plaqueBadge.appendChild(plaqueIcon);
    plaqueBadge.appendChild(document.createTextNode(`${t("v2.retiredPlaque")} · #${state.player.jerseyNumber ?? 7}`));
    panel.appendChild(plaqueBadge);
  }

  const cs = state.player.careerStats ?? {};
  const club = getClubById(state.player.clubId || state.player.favoriteClubId);
  const db = getMasterDb();
  const pal = club?.id ? db?.visuals?.palettesByClubId?.[club.id] : null;
  const spec = getCardTierSpec(state.player, db);
  const shareSummary = {
    playerName: state.player.name,
    clubId: club?.id || state.player.clubId || "kbo_gwangju",
    clubNameKo: club?.nameKo || state.player.teamName,
    clubNameEn: club?.nameEn || state.player.teamName,
    jerseyNumber: state.player.jerseyNumber ?? 7,
    cardTier: spec.tier,
    runNumber: state.regression?.runs ?? state.regression?.runCount ?? 1,
    careerYears: (state.player.careerHistory ?? []).length || 1,
    totalWar: +Math.max(0, (hof.total || 0) / 5).toFixed(1),
    peakOvr: Math.round(overallScore(state.player)),
    hits: cs.h ?? 0,
    hr: cs.hr ?? 0,
    wins: cs.w ?? 0,
    strikeouts: cs.pK ?? 0,
    kboRings: (state.player.championships ?? []).filter((c) => c.stage !== "mlb").length,
    wsRings: (state.player.championships ?? []).filter((c) => c.stage === "mlb").length,
    mvpCount: (state.player.awards ?? []).filter((a) => /mvp/i.test(String(a.key ?? a))).length,
    isRetiredNumber: Boolean(state.player.isRetiredNumberInducted || retiredRes?.inducted),
    earnedRebirthPts: effectiveHofTotal + (retiredRes?.bonusPts ?? 0),
  };
  shareSummary.proofCode = generateChallengeProofCode(shareSummary);

  const shareCanvas = document.createElement("canvas");
  shareCanvas.id = "retirement-share-canvas";
  shareCanvas.style.cssText = "width:100%; height:auto; aspect-ratio:1200 / 630; border-radius:8px; border:1px solid var(--border); margin-bottom:8px;";
  renderRetirementShareCard(shareCanvas, shareSummary, pal || {}, getLocale());
  panel.appendChild(shareCanvas);

  const shareBtn = document.createElement("button");
  shareBtn.type = "button";
  shareBtn.id = "download-share-card-btn";
  shareBtn.textContent = t("v2.shareCard");
  shareBtn.style.cssText = "width:100%; padding:10px; margin-bottom:10px;";
  shareBtn.addEventListener("click", () => {
    exportOrShareCareerCard(shareCanvas).catch(() => {});
  });
  panel.appendChild(shareBtn);

  // Cloud save - shown only when an active local save remains (not after career termination).
  if (hasSave() && isSignedIn() && !isAnonymousUser()) {
    const cloudBtn = document.createElement("button");
    cloudBtn.type = "button";
    cloudBtn.textContent = t("cloud.saveBtn");
    cloudBtn.style.cssText = "width:100%; padding:10px; margin-bottom:8px;";
    cloudBtn.addEventListener("click", async () => {
      // 충돌 확인: 클라우드가 로컬보다 명백히 더 새것이면 (60초+) confirm 모달.
      // 다른 기기에서 더 진행한 세이브를 실수로 덮어쓰지 않도록.
      const meta = await getCloudSaveMeta();
      const localTs = Date.now();   // 지금 저장하면 lastSaved = now
      if (meta?.exists && meta.clientLastSaved && meta.clientLastSaved > localTs + 60000) {
        if (!confirm(t("cloud.confirmOverwriteCloud"))) return;
      }
      cloudBtn.disabled = true;
      cloudBtn.textContent = t("cloud.saving");
      saveGame();
      const r = await saveToCloud();
      cloudBtn.disabled = false;
      if (r.ok) {
        cloudBtn.textContent = t("cloud.saveSuccess");
        pushToast(t("cloud.saveSuccess"), "good");
      } else {
        cloudBtn.textContent = t("cloud.saveBtn");
        pushToast(t("cloud.saveFailed"), "bad");
      }
    });
    panel.appendChild(cloudBtn);
  }

  // 상점 진입 + 메뉴로 (가로 2버튼)
  const btnRow = document.createElement("div");
  btnRow.style.cssText = "display:grid; grid-template-columns:1fr 1fr; gap:8px;";

  const shopBtn = document.createElement("button");
  shopBtn.className = "primary";
  shopBtn.textContent = t("regression.enterShop");
  shopBtn.style.cssText = "padding:10px; font-weight:700;";
  shopBtn.addEventListener("click", () => route("shop", { mode: "rebirth" }));
  btnRow.appendChild(shopBtn);

  const menuBtn = document.createElement("button");
  menuBtn.textContent = t("common.returnToMenu");
  menuBtn.style.cssText = "padding:10px;";
  menuBtn.addEventListener("click", () => route("menu"));
  btnRow.appendChild(menuBtn);

  panel.appendChild(btnRow);

  const dreamBtn = document.createElement("button");
  dreamBtn.type = "button";
  dreamBtn.id = "open-dreamteam-ended-btn";
  dreamBtn.className = "gold";
  dreamBtn.style.cssText = "width:100%; padding:10px; margin-top:8px; font-weight:800;";
  dreamBtn.textContent = getLocale() === "ko" ? "🏟️ 레전드 드림팀 편성 · CPU 도장깨기" : "🏟️ Legend Dream Team & CPU Quest";
  dreamBtn.addEventListener("click", () => {
    sfx("good");
    route("dreamteam");
  });
  panel.appendChild(dreamBtn);

  return panel;
}

function _computeHofForState() {
  return computeHallOfFameScore(state.player);
}
function _hofRank(score) {
  return hofRank(score);
}

// 진로 선택 패널 — 졸업 시 표시. 카드 4개: 프로1군 / 프로2군 / 대학 / 은퇴.
function renderCareerPathPanel(route) {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "12px";

  const title = document.createElement("h3");
  title.style.cssText = "margin:0 0 6px; font-size:14px; color:var(--accent-2);";
  title.textContent = t("careerPath.title");
  panel.appendChild(title);

  const desc = document.createElement("div");
  desc.className = "muted small";
  desc.style.cssText = "margin-bottom:8px; font-size:11px;";
  desc.textContent = t("careerPath.desc");
  panel.appendChild(desc);

  const eligible = eligibleCareerPaths(state.player);
  const scoreLine = document.createElement("div");
  scoreLine.className = "muted small";
  scoreLine.style.cssText = "margin-bottom:10px; font-size:11px;";
  scoreLine.textContent = t("careerPath.yourScore", { score: eligible.score.toFixed(0) });
  panel.appendChild(scoreLine);

  const grid = document.createElement("div");
  grid.style.cssText = "display:grid; grid-template-columns:1fr 1fr; gap:8px;";

  const isDevChallenge = Boolean(
    state.player?.challengeThemeId
    && (state.player?.challengeStartStatus === "developmental" || state.player?.isDevelopmental)
    && state.player?.stage === "high"
  );
  const options = [
    { key: "univ",   labelKey: "univLabel",   descKey: "univDesc",   enabled: eligible.univ && !isDevChallenge },
    { key: "kbo",    labelKey: "kboLabel",    descKey: "kboDesc",    enabled: eligible.kbo },
    { key: "mlb",    labelKey: "mlbLabel",    descKey: "mlbDesc",    enabled: eligible.mlb && !isDevChallenge },
    { key: "retire", labelKey: "retireLabel", descKey: "retireDesc", enabled: eligible.retire },
  ];

  for (const opt of options) {
    const card = document.createElement("button");
    card.style.cssText = `
      display:block; padding:10px; text-align:left;
      background:var(--panel-2); border:1px solid var(--border); border-radius:6px;
      cursor:${opt.enabled ? "pointer" : "not-allowed"};
      opacity:${opt.enabled ? "1" : "0.45"};
      width:100%; color:inherit; font-family:inherit;
    `;
    card.disabled = !opt.enabled;

    const lbl = document.createElement("div");
    lbl.style.cssText = "font-weight:700; font-size:13px; margin-bottom:3px; color:var(--accent);";
    lbl.textContent = t("careerPath." + opt.labelKey);
    card.appendChild(lbl);

    const d = document.createElement("div");
    d.style.cssText = "font-size:10px; color:var(--muted); line-height:1.3;";
    if (opt.key === "mlb" && opt.enabled) {
      const offerNames = eligible.mlbOffers.map(o => o.name).join(", ");
      d.textContent = t("careerPath.mlbOffer", { teams: offerNames });
    } else {
      d.textContent = opt.enabled
        ? t("careerPath." + opt.descKey)
        : t(opt.key === "univ" && state.player?.stage === "univ" ? "careerPath.univDone" : "careerPath.locked");
    }
    card.appendChild(d);

    if (opt.enabled) {
      card.addEventListener("click", e => {
        e.preventDefault();
        chooseCareerPath(opt.key, eligible, route);
      });
    }
    grid.appendChild(card);
  }
  panel.appendChild(grid);
  return panel;
}

// 진로 카드 선택 처리:
//   univ   → 그대로 univ stage 진입
//   kbo    → 드래프트 → 1군/2군/미지명 분기. 미지명이면 은퇴 toast + retire.
//   mlb    → 오퍼 팀 선택 모달 → 수락 시 시작 stage 결정 (마이너 단계)
//   retire → 은퇴
let careerPathInFlight = false;
function chooseCareerPath(key, eligible, route) {
  if (careerPathInFlight) return;   // 더블클릭 → 드래프트/전환 중복 실행 방지
  careerPathInFlight = true;
  const proceed = (stage, teamOverride = null, extraOpts = {}) => {
    careerPathInFlight = false;
    advanceToNextSeason();
    transitionToStage(stage, teamOverride, extraOpts);
    state.offseason = null;
    state.paused = true;
    saveGame();
    route("weekly");
  };

  if (key === "univ" || key === "retire") {
    proceed(key === "univ" ? "univ" : "retire");
    return;
  }
  if (key === "kbo") {
    openDraftLiveModal(state.player, (draft) => {
      if (!draft.picked) proceed("retire");
      else proceed(draft.stage, draft.teamName, {
        clubId: draft.clubId,
        isDevelopmental: draft.isDevelopmental,
        jerseyNumber: draft.jerseyNumber,
        signingBonus: draft.signingBonus ?? 0,
      });
    });
    return;
  }
  if (key === "mlb") {
    openMLBOfferModal(eligible.mlbOffers, (chosenTeam) => {
      if (!chosenTeam) {
        // 거절 → KBO 드래프트 라이브 모달로 fallback
        openDraftLiveModal(state.player, (draft) => {
          if (!draft.picked) proceed("retire");
          else proceed(draft.stage, draft.teamName, {
            clubId: draft.clubId,
            isDevelopmental: draft.isDevelopmental,
            jerseyNumber: draft.jerseyNumber,
            signingBonus: draft.signingBonus ?? 0,
          });
        });
      } else {
        const startStage = determineMLBStartStage(nationalTeamRating(state.player));
        proceed(startStage, chosenTeam.name, { clubId: chosenTeam.clubId });
      }
    });
  }
}

// KBO 드래프트 라이브 모달 — 라운드별 픽 라인 누적 → 본인 호명 → 결과 카드.
// onClose 콜백에 { picked, stage, round, signingBonus, teamName, clubId, isDevelopmental, jerseyNumber } 전달.
function openDraftLiveModal(player, onClose) {
  const rawOnClose = onClose;
  let closedOnce = false;
  onClose = (res) => {
    if (closedOnce) return;
    closedOnce = true;
    rawOnClose(res);
  };
  const isDevChallenge = Boolean(
    player?.challengeThemeId
    && (player?.challengeStartStatus === "developmental" || player?.isDevelopmental)
  );
  const rawDraft = kboDraft(player);
  const draft = isDevChallenge
    ? { ...rawDraft, picked: false, status: "undrafted", stage: null, round: null, signingBonus: 0 }
    : rawDraft;
  const locale = getLocale();
  const teamPool = getTeamPool("pro1", locale);
  const teamNames = teamPool.map(t => t.name);
  const myTeamName = draft.picked
    ? (draft.teamName || teamNames[Math.floor(Math.random() * teamNames.length)])
    : null;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  // 외부 정리(뒤로가기 등)로 모달이 취소되면 잠금 해제.
  backdrop.addEventListener("nir:modal-close", () => { if (!closedOnce) careerPathInFlight = false; }, { once: true });
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.position = "relative";
  dialog.style.maxWidth = "360px";

  let status = "announce";
  const linesContainer = document.createElement("div");
  linesContainer.style.cssText = "max-height:220px; overflow-y:auto; padding:8px; background:var(--panel-2); border:1px solid var(--border); border-radius:6px; font-size:11px; line-height:1.7; margin:12px 0;";

  function rerender() {
    dialog.innerHTML = "";
    const h = document.createElement("h2");
    h.textContent = t("careerPath.draftTitle");
    dialog.appendChild(h);

    if (status === "announce") {
      const desc = document.createElement("p");
      desc.className = "muted small";
      desc.style.margin = "0 0 14px";
      desc.style.lineHeight = "1.5";
      desc.textContent = t("careerPath.draftAnnounceDesc");
      dialog.appendChild(desc);

      const btn = document.createElement("button");
      btn.className = "primary";
      btn.style.cssText = "width:100%; padding:12px; font-weight:700;";
      btn.textContent = t("careerPath.draftStartBtn");
      btn.addEventListener("click", e => {
        e.preventDefault();
        if (status !== "announce") return;
        status = "picking";
        rerender();
        startPicking();
      });
      dialog.appendChild(btn);
    } else if (status === "picking") {
      dialog.appendChild(linesContainer);
    } else {
      dialog.appendChild(linesContainer);
      const title = document.createElement("h3");
      title.style.cssText = "margin:12px 0 4px; color:var(--accent); font-size:14px;";
      title.textContent = draft.picked
        ? t("careerPath.draftPickedTitle", { round: draft.round })
        : t("careerPath.draftUndraftedTitle");
      dialog.appendChild(title);

      const desc = document.createElement("p");
      desc.className = "muted small";
      desc.style.margin = "0 0 14px";
      desc.style.lineHeight = "1.5";
      desc.textContent = draft.picked
        ? t("careerPath.draftPickedDesc", {
            team: myTeamName,
            stage: t("stage." + draft.stage),
            bonus: draft.signingBonus.toLocaleString(),
          })
        : t("careerPath.draftUndraftedDesc");
      dialog.appendChild(desc);

      if (draft.picked) {
        const spotCard = document.createElement("div");
        spotCard.className = "draft-spotlight-card";
        const emblemSrc = draft.clubId ? getClubEmblemAsset(draft.clubId) : null;
        if (emblemSrc) {
          const emb = document.createElement("img");
          emb.src = emblemSrc;
          emb.alt = myTeamName || "";
          emb.className = "draft-spotlight-emblem pixel-canvas";
          emb.addEventListener("error", () => { emb.style.display = "none"; }, { once: true });
          spotCard.appendChild(emb);
        }
        const spotMeta = document.createElement("div");
        spotMeta.className = "draft-spotlight-meta";
        const roundTag = document.createElement("div");
        roundTag.className = "draft-spotlight-badge";
        roundTag.textContent = locale === "ko"
          ? `⚾ ${draft.round ? `${draft.round}라운드 지명` : "육성선수 입단"} · ${myTeamName}`
          : `⚾ ${draft.round ? `Round ${draft.round} Pick` : "Developmental Sign"} · ${myTeamName}`;
        const scoutLine = document.createElement("div");
        scoutLine.className = "draft-spotlight-scout";
        const isTwoWay = state.player?.archetype === "two_way" || (state.player?.talents?.length ?? 0) >= 2;
        scoutLine.textContent = locale === "ko"
          ? (draft.round === 1
              ? (isTwoWay ? "\"고교 무대를 평정한 즉시전력감 이도류 — 구단의 미래를 맡긴다!\"" : "\"스카우트 만장일치 1라운드 최상위 지명 — 차세대 프랜차이즈 스타!\"")
              : "\"잠재력과 야구 센스를 높이 평가한 전략적 지명 — 프로 무대에서 꽃피워라!\"")
          : (draft.round === 1
              ? "\"Unanimous 1st-round franchise cornerstone — ready to electrify the pro stage!\""
              : "\"High-upside pro selection — scouts love your ceiling and grit!\"");
        spotMeta.appendChild(roundTag);
        spotMeta.appendChild(scoutLine);
        spotCard.appendChild(spotMeta);
        dialog.appendChild(spotCard);
        dialog.appendChild(eventCut("eventDraft"));   // 입단 컷
      }

      if (!draft.picked && draft.developmentalOffer) {
        const dev = draft.developmentalOffer;
        const devBtn = document.createElement("button");
        devBtn.type = "button";
        devBtn.className = isDevChallenge ? "primary" : "";
        devBtn.style.cssText = isDevChallenge
          ? "width:100%; padding:12px; margin-bottom:6px; font-weight:700;"
          : "width:100%; padding:10px; margin-bottom:6px; border-color:var(--accent-2); color:var(--accent-2); font-weight:700;";
        devBtn.textContent = locale === "ko"
          ? `${dev.teamName} 육성선수 입단 (#${dev.jerseyNumber})`
          : `Join ${dev.teamName} as Developmental (#${dev.jerseyNumber})`;
        devBtn.addEventListener("click", e => {
          e.preventDefault();
          backdrop.remove();
          onClose({
            picked: true,
            stage: dev.stage,
            round: null,
            signingBonus: 0,
            teamName: dev.teamName,
            clubId: dev.clubId,
            isDevelopmental: true,
            jerseyNumber: dev.jerseyNumber,
          });
        });
        dialog.appendChild(devBtn);
      }

      const btn = document.createElement("button");
      btn.className = draft.picked ? "primary" : "";
      btn.style.cssText = "width:100%; padding:12px; font-weight:700;";
      btn.textContent = draft.picked ? t("careerPath.draftResultBtn") : t("careerPath.draftRetireBtn");
      btn.addEventListener("click", e => {
        e.preventDefault();
        backdrop.remove();
        onClose({ ...draft, teamName: myTeamName });
      });
      dialog.appendChild(btn);
    }
  }

  function addLine(html, highlight = false) {
    const line = document.createElement("div");
    if (highlight) line.style.cssText = "color:var(--accent); font-weight:700; padding:4px 0; border-top:1px solid var(--accent); border-bottom:1px solid var(--accent); margin:4px 0;";
    line.innerHTML = html;
    linesContainer.appendChild(line);
    linesContainer.scrollTop = linesContainer.scrollHeight;
  }

  function patchDraftResultVisual() {
    dialog.style.position = "relative";
    const targetClubId = draft.picked ? draft.clubId : draft.developmentalOffer?.clubId;
    for (const img of dialog.querySelectorAll("img")) {
      const handleBroken = () => {
        if (targetClubId && typeof hasClubEmblemAsset === "function" && hasClubEmblemAsset(targetClubId)) {
          img.src = getClubEmblemAsset(targetClubId);
          img.style.width = "64px";
          img.style.height = "64px";
          img.style.objectFit = "contain";
          img.style.margin = "8px auto";
          img.style.display = "block";
        } else {
          img.style.display = "none";
          if (img.parentElement && img.parentElement !== dialog && img.parentElement.children.length === 1) {
            img.parentElement.style.display = "none";
          }
        }
      };
      if (!img.getAttribute("src") || (img.complete && img.naturalWidth === 0)) handleBroken();
      else img.addEventListener("error", handleBroken, { once: true });
    }
    normalizeWeeklyModalAndSummaryDom();
  }

  function startPicking() {
    const maxRound = draft.picked ? draft.round : 10;
    let r = 1;
    function step() {
      if (r > maxRound) {
        status = "result";
        rerender();
        patchDraftResultVisual();
        return;
      }
      const isMyRound = (r === maxRound && draft.picked);
      if (isMyRound) {
        addLine(t("careerPath.draftMyPickLine", { round: r, team: myTeamName }), true);
      } else {
        const others = teamNames.filter(n => n !== myTeamName);
        const otherTeam = others[Math.floor(Math.random() * others.length)];
        const fakeName = randomName(locale);
        addLine(t("careerPath.draftRoundLine", { round: r, team: otherTeam, name: fakeName }));
      }
      r++;
      setTimeout(step, 600);
    }
    step();
  }

  rerender();
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
}

// KBO→MLB 도전 모달 — 포스팅(7시즌)/해외FA(9시즌). 팀 수락 시 MLB 이적, 거절 시 KBO 잔류(onDecline).
function showMLBChallengeModal(challenge, route, onDecline) {
  state.paused = true;
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.maxWidth = "340px";

  const h = document.createElement("h2");
  h.textContent = t("mlbChallenge.title");
  dialog.appendChild(h);

  const desc = document.createElement("div");
  desc.className = "muted small";
  desc.style.cssText = "margin:0 0 12px; line-height:1.5;";
  desc.textContent = t(challenge.type === "fa" ? "mlbChallenge.descFa" : "mlbChallenge.descPosting",
    { seasons: challenge.kboSeasons });
  dialog.appendChild(desc);

  for (const team of challenge.offers) {
    const btn = document.createElement("button");
    btn.style.cssText = "display:block; width:100%; padding:10px; margin-bottom:6px; text-align:left; background:var(--panel-2); border:1px solid var(--accent); color:inherit; font-family:inherit; cursor:pointer; border-radius:6px;";
    btn.innerHTML = `<div style="font-weight:700; color:var(--accent); font-size:13px">${team.name}</div><div style="font-size:10px; color:var(--muted); margin-top:2px">${t("careerPath.teamAvgOvr", { ovr: teamAvgOvr(team.strength, "mlb") })}</div>`;
    btn.addEventListener("click", e => {
      e.preventDefault();
      showConfirmModal({
        title: t("mlbChallenge.title"),
        message: t("mlbChallenge.confirm", { team: team.name }),
        onConfirm: () => {
          backdrop.remove();
          // 진로선택과 동일: advanceToNextSeason() 후 MLB stage 로 전이.
          advanceToNextSeason();
          const startStage = determineMLBStartStage(nationalTeamRating(state.player));
          transitionToStage(startStage, team.name);
          state.offseason = null;
          state.paused = true;
          saveGame();
          route("weekly");
        },
      });
    });
    dialog.appendChild(btn);
  }

  const reject = document.createElement("button");
  reject.className = "danger";
  reject.style.cssText = "width:100%; margin-top:8px; padding:10px;";
  reject.textContent = t("mlbChallenge.reject");
  reject.addEventListener("click", e => {
    e.preventDefault();
    backdrop.remove();
    onDecline();
  });
  dialog.appendChild(reject);

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
}

// 훈련 방향 점검 모달 — 최고비중 스탯 cap 도달 시. 변경=훈련방향 탭 이동(일시정지 유지) / 유지=닫기.
function openTrainSwitchModal(route) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.maxWidth = "320px";

  const h = document.createElement("h2");
  h.textContent = t("trainSwitch.title");
  dialog.appendChild(h);

  const stat = topWeightStat(state.autoMode);
  const desc = document.createElement("p");
  desc.className = "muted small";
  desc.style.cssText = "margin:0 0 14px; line-height:1.5;";
  desc.textContent = t("trainSwitch.desc", {
    label: t("preset." + state.autoMode + ".label"),
    stat: stat ? t("stat." + stat) : "",
  });
  dialog.appendChild(desc);

  const change = document.createElement("button");
  change.className = "primary";
  change.style.cssText = "width:100%; padding:10px; margin-bottom:6px; font-weight:700;";
  change.textContent = t("trainSwitch.btnChange");
  change.addEventListener("click", e => {
    e.preventDefault();
    backdrop.remove();
    weeklyCarouselIdx = 0;          // 훈련방향 탭(슬라이드 0)
    route("weekly");                 // 일시정지 유지한 채 이동
  });
  dialog.appendChild(change);

  const keep = document.createElement("button");
  keep.style.cssText = "width:100%; padding:10px;";
  keep.textContent = t("trainSwitch.btnKeep");
  keep.addEventListener("click", e => {
    e.preventDefault();
    backdrop.remove();               // 그대로(일시정지 유지, 재생은 사용자가)
  });
  dialog.appendChild(keep);

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
}

// MLB 오퍼 모달 — 팀 목록 + 수락(팀 선택)/거절. 거절 시 onChoose(null).
function openMLBOfferModal(offers, onChoose) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.addEventListener("nir:modal-close", () => { careerPathInFlight = false; }, { once: true });
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.position = "relative";
  dialog.style.maxWidth = "340px";

  const h = document.createElement("h2");
  h.textContent = t("careerPath.mlbOfferTitle");
  dialog.appendChild(h);

  const desc = document.createElement("div");
  desc.className = "muted small";
  desc.style.margin = "0 0 12px";
  desc.textContent = t("careerPath.mlbOfferDesc");
  dialog.appendChild(desc);

  function pick(team) {
    backdrop.remove();
    onChoose(team);
  }

  for (const team of offers) {
    const btn = document.createElement("button");
    btn.style.cssText = "display:block; width:100%; padding:10px; margin-bottom:6px; text-align:left; background:var(--panel-2); border:1px solid var(--accent); color:inherit; font-family:inherit; cursor:pointer; border-radius:6px;";
    btn.innerHTML = `<div style="font-weight:700; color:var(--accent); font-size:13px">${team.name}</div><div style="font-size:10px; color:var(--muted); margin-top:2px">${t("careerPath.teamAvgOvr", { ovr: teamAvgOvr(team.strength, "mlb") })}</div>`;
    btn.addEventListener("click", e => {
      e.preventDefault();
      showConfirmModal({
        title: t("careerPath.mlbOfferTitle"),
        message: t("careerPath.confirmMlb", { team: team.name }),
        onConfirm: () => pick(team),
      });
    });
    dialog.appendChild(btn);
  }

  const reject = document.createElement("button");
  reject.className = "danger";
  reject.style.cssText = "width:100%; margin-top:8px; padding:10px;";
  reject.textContent = t("careerPath.mlbReject");
  reject.addEventListener("click", e => { e.preventDefault(); pick(null); });
  dialog.appendChild(reject);

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
}

// 포스트시즌 모달 — 시즌 종료 시 pro1/mlb 진출 자격이 있으면 발동.
// PO 진행 중 — 시즌 종합 화면 대신 표시되는 대기 화면.
// 정규시즌 종료 라벨 + 포스트시즌 진행 안내. 실제 동작은 위에 뜨는 PO 모달.
function renderPostseasonStandby(root, route) {
  root.innerHTML = "";
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.cssText = "padding:20px; text-align:center;";
  const h = document.createElement("h2");
  h.style.cssText = "margin:0 0 8px;";
  h.textContent = t("postseason.standbyTitle");
  panel.appendChild(h);
  const sub = document.createElement("p");
  sub.className = "muted small";
  sub.style.cssText = "margin:0; line-height:1.5;";
  sub.textContent = t("postseason.standbyDesc");
  panel.appendChild(sub);
  root.appendChild(panel);
}

// PO 라운드 → coachJudgment gateType 매핑.
// KS/WS    = championship (1~3등 SP)
// po/cs    = po_long      (1~4등 SP)
// wc/spo/ds = po_short    (1~5등 SP)
function gateTypeForRound(round) {
  if (round === "ks" || round === "js" || round === "ws") return "championship";
  if (round === "po" || round === "cs") return "po_long";
  return "po_short";
}

// skipFinalsModal ON 시 — 시리즈/라운드 전부 자동 시뮬 + 보상 적용. 토스트만 알림.
function autoRunPostseason(ps) {
  const player = state.player;
  const league = state.league;
  const myTeam = getPlayerTeam(league);
  let safety = 50;  // 무한 루프 가드
  while (ps && safety-- > 0) {
    // 매 게임마다 roles 새로 굴림 (수동 모달과 일관). round 별 gateType 적용.
    const roles = decideRolesForGame(player, myTeam, { gateType: gateTypeForRound(ps.round) });
    const result = simulatePostseasonGame(player, league, ps.opponent, ps.stage, roles);
    // 무승부(연장 후 동점) — 시리즈는 승부가 나야 하므로 미집계하고 재경기. (무승부가 상대 승으로 잡히던 버그 방지)
    if (!result || result.winner == null) continue;
    if (result?.mainPlayer && (result.mainPlayer.roles?.bat || result.mainPlayer.roles?.pitch)) {
      mergeSeasonStats(player, result.mainPlayer);
      applyGameExperience(player, result.mainPlayer);
      player.seasonStats.games = (player.seasonStats.games ?? 0) + 1;
    }
    const myEntry = result.home.team.isPlayerTeam ? result.home : result.away;
    const oppEntry = myEntry === result.home ? result.away : result.home;
    const won = result.winner === myEntry.team.name;
    recordSeriesGame(ps, won, myEntry.score, oppEntry.score);

    if (isSeriesClinched(ps)) {
      const winner = seriesWinner(ps);
      const myWonSeries = winner === "my";
      const isFinalRound = (ps.round === "ks" || ps.round === "js" || ps.round === "ws");
      applyRoundReward(player, ps.round, myWonSeries);
      ps.completedRounds = ps.completedRounds ?? [];
      ps.completedRounds.push({
        round: ps.round,
        won: myWonSeries,
        scoreMy: ps.seriesWins.my, scoreOpp: ps.seriesWins.opp,
        seriesWins: { ...ps.seriesWins },
      });

      // 토스트 — 라운드 결과
      const label = t("postseason.title." + ps.round);
      const resultLabel = myWonSeries
        ? t("postseason.winLabel")
        : t("postseason.loseLabel");
      pushToast(`${label} ${resultLabel} ${ps.seriesWins.my}-${ps.seriesWins.opp}`, myWonSeries ? "good" : "bad");

      // 시리즈 종료 — 다음 라운드 또는 포스트시즌 종료
      if (myWonSeries && !isFinalRound) {
        advanceToNextRound(ps);
        continue;
      }
      // 포스트시즌 종료
      pushPostseasonRecord(player, ps.stage, ps.round, myWonSeries && isFinalRound);
      return;
    }
    // 시리즈 진행중 — 다음 게임 루프
  }
}

// announce → result 반복 (라운드별). 우승 시 다음 라운드, 패배 시 종료.
function showPostseasonModalIfNeeded(route) {
  const ps = state.pendingPostseason;
  if (!ps || document.querySelector("[data-modal='postseason']")) return;

  // skipFinalsModal ON → 모든 시리즈/라운드 자동 시뮬 + 보상 적용 후 모달 없이 종료.
  if (state.settings?.skipFinalsModal) {
    autoRunPostseason(ps);
    state.pendingPostseason = null;
    saveGame();
    route("weekly");
    return;
  }

  state.paused = true;
  saveGame();

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.dataset.modal = "postseason";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.position = "relative";
  dialog.style.maxWidth = "360px";

  function playNextSeriesGame(ps) {
    ps.result = simulatePostseasonGame(state.player, state.league, ps.opponent, ps.stage, ps.rolesPreroll);
    ps._gameStatsDeferred = true;
    ps.status = "playing";
    saveGame();
  }

  function rerender() {
    dialog.replaceChildren(...dialog.querySelectorAll(".modal-close"));
    // playing 단계는 playLiveGame 이 자체 제목 + 라이브 UI 를 통째로 빌드함 — 외부 h2 생략.
    if (ps.status !== "playing") {
      const h = document.createElement("h2");
      h.textContent = t("postseason.title." + ps.round);
      dialog.appendChild(h);
    }

    if (ps.status === "announce") {
      const desc = document.createElement("p");
      desc.className = "muted small";
      desc.style.margin = "0 0 8px";
      desc.style.lineHeight = "1.5";
      const lengthLabel = ps.seriesLength > 1
        ? t("postseason.seriesIntro", { len: ps.seriesLength, wins: winsToClinch(ps.seriesLength) })
        : t("postseason.singleGame");
      desc.innerHTML = `${t("postseason.announceDesc", { opponent: ps.opponent.name })}<br>${lengthLabel}`;
      dialog.appendChild(desc);

      // 다음 게임 출전 굴림 — 매 게임마다 새로 (휴식일수/컨디션 반영). round 별 gateType 적용.
      const myTeam = getPlayerTeam(state.league);
      ps.rolesPreroll = decideRolesForGame(state.player, myTeam, { gateType: gateTypeForRound(ps.round) });
      const roleBox = document.createElement("div");
      roleBox.className = "small";
      roleBox.style.cssText = "margin:0 0 12px; padding:6px 10px; background:var(--panel-2); border:1px solid var(--border); border-radius:6px; line-height:1.5;";
      roleBox.appendChild(renderRoleLine(state.player, gameParticipation(state.player, myTeam, ps.rolesPreroll, ps.result)));
      dialog.appendChild(roleBox);

      // 지난 라운드 누적 결과
      if (ps.completedRounds && ps.completedRounds.length > 0) {
        const box = document.createElement("div");
        box.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:8px; margin-bottom:12px; font-size:11px;";
        for (const r of ps.completedRounds) {
          const line = document.createElement("div");
          line.style.padding = "2px 0";
          line.style.color = r.won ? "var(--good)" : "var(--bad)";
          // 시리즈 시 시리즈 점수 표시 (seriesWins), 아니면 한 게임 점수
          const tail = r.seriesWins ? `${r.seriesWins.my}-${r.seriesWins.opp}` : `${r.scoreMy}-${r.scoreOpp}`;
          line.textContent = `${t("postseason.title." + r.round)} — ${r.won ? "W" : "L"} ${tail}`;
          box.appendChild(line);
        }
        dialog.appendChild(box);
      }

      const btn = document.createElement("button");
      btn.className = "primary";
      btn.style.cssText = "width:100%; padding:12px; font-weight:700;";
      btn.textContent = t("postseason.btnPlay");
      btn.addEventListener("click", e => {
        e.preventDefault();
        playNextSeriesGame(ps);
        rerender();
      });
      dialog.appendChild(btn);
    } else if (ps.status === "playing") {
      // 라이브 진행 — 결승 모달과 동일 라이브 UI 재사용.
      const gameNum = (ps.seriesGames?.length ?? 0) + 1;
      playLiveGame(dialog, ps.result, {
        titleText: t("postseason.title." + ps.round),
        subtitleText: ps.seriesLength > 1 ? t("postseason.gameNSubtitle", {
          n: gameNum,
          total: ps.seriesLength,
          wins: winsToClinch(ps.seriesLength),
        }) : null,
        onComplete: result => {
          ps.result = result;
          ps.status = "result";
          rerender();
        },
      });
      return;  // dialog 자체 빌드 완료 — 아래 result 분기로 떨어지면 안 됨
    } else if (ps.status === "result") {
      const r = ps.result;
      const myEntry  = r.home.team.isPlayerTeam ? r.home : r.away;
      const oppEntry = myEntry === r.home ? r.away : r.home;
      const isDraw = r.winner == null || myEntry.score === oppEntry.score;
      const won = !isDraw && r.winner === myEntry.team.name;

      // 한 게임 결과 누적 (시리즈 단위). 무승부면 미집계(재경기), 한 번만 처리.
      const gameUnprocessed = !ps._gameProcessed;
      if (gameUnprocessed) {
        // In-progress saves from before deferred stats already include this game's simulated stats and XP.
        if (ps._gameStatsDeferred && mergeLiveGameStatsOnce(state.player, r)
            && (r.mainPlayer.roles?.bat || r.mainPlayer.roles?.pitch)) {
          applyGameExperience(state.player, r.mainPlayer);
          state.player.seasonStats.games = (state.player.seasonStats.games ?? 0) + 1;
        }
        if (!isDraw) recordSeriesGame(ps, won, myEntry.score, oppEntry.score);
        ps._gameProcessed = true;
      }

      // 결과 카드 — 게임 점수 + 시리즈 누적 점수
      const tone = isDraw ? "muted" : (won ? "good" : "bad");
      const resCard = document.createElement("div");
      resCard.style.cssText = `background:var(--panel-2); border:1px solid var(--${tone}); border-radius:8px; padding:14px; margin-bottom:12px; text-align:center;`;
      const title = document.createElement("div");
      title.style.cssText = `font-size:22px; font-weight:800; color:var(--${tone}); margin-bottom:6px;`;
      title.textContent = isDraw
        ? (getLocale() === "ko" ? "무승부 (재경기)" : "Draw (Replay)")
        : (won ? t("postseason.winLabel") : t("postseason.loseLabel"));
      resCard.appendChild(title);
      const score = document.createElement("div");
      score.style.cssText = "font-size:18px; font-weight:700;";
      score.textContent = `${myEntry.team.name} ${myEntry.score} — ${oppEntry.score} ${oppEntry.team.name}`;
      resCard.appendChild(score);
      if (ps.seriesLength > 1) {
        const sLine = document.createElement("div");
        sLine.style.cssText = "margin-top:6px; font-size:12px; color:var(--muted); font-weight:700;";
        sLine.textContent = t("postseason.seriesScore", { my: ps.seriesWins.my, opp: ps.seriesWins.opp });
        resCard.appendChild(sLine);
      }
      dialog.appendChild(resCard);

      const clinched = isSeriesClinched(ps);
      const winner = seriesWinner(ps);  // "my" | "opp" | null
      const myWonSeries = winner === "my";
      const isFinalRound = (ps.round === "ks" || ps.round === "js" || ps.round === "ws");

      // 시리즈가 끝나면 보상 부여 + completedRounds 누적
      const roundUnprocessed = clinched && !ps._roundProcessed;
      if (roundUnprocessed) {
        const changes = applyRoundReward(state.player, ps.round, myWonSeries);
        ps.completedRounds = ps.completedRounds ?? [];
        ps.completedRounds.push({
          round: ps.round,
          won: myWonSeries,
          scoreMy: ps.seriesWins.my, scoreOpp: ps.seriesWins.opp,
          seriesWins: { ...ps.seriesWins },
        });
        ps._roundProcessed = true;
        ps._lastChanges = changes;
      }
      if (gameUnprocessed || roundUnprocessed) saveGame();
      const changes = ps._lastChanges ?? [];
      const fameChange = changes.find(c => c.group === "meta" && c.stat === "fame");
      if (fameChange) {
        const reward = document.createElement("div");
        reward.style.cssText = "background:var(--panel-2); border-radius:6px; padding:8px; margin-bottom:12px; font-size:11px;";
        const header = document.createElement("div");
        header.style.cssText = "font-size:11px; color:var(--accent-2); font-weight:700; margin-bottom:4px;";
        header.textContent = t("postseason.rewardTitle");
        reward.appendChild(header);
        const line = document.createElement("div");
        line.textContent = `${t("offseason.fame")}: +${fameChange.delta}`;
        reward.appendChild(line);
        dialog.appendChild(reward);
      }

      // 다음 버튼 — 시리즈 진행중 / 시리즈 끝 + 우승 → 다음 라운드 / 시리즈 끝 + 탈락 → 종료
      const btn = document.createElement("button");
      btn.className = "primary";
      btn.style.cssText = "width:100%; padding:12px; font-weight:700;";
      if (!clinched) {
        btn.textContent = t("postseason.btnNextGame");
        btn.addEventListener("click", e => {
          e.preventDefault();
          ps._gameProcessed = false;  // 다음 게임 처리 가능하게 reset
          playNextSeriesGame(ps);
          rerender();
        });
      } else if (myWonSeries && !isFinalRound) {
        btn.textContent = t("postseason.btnNextRound");
        btn.addEventListener("click", e => {
          e.preventDefault();
          advanceToNextRound(ps);
          ps._gameProcessed = false;
          ps._roundProcessed = false;
          ps._lastChanges = null;
          saveGame();
          rerender();
        });
      } else {
        btn.textContent = t("postseason.btnEnd");
        btn.addEventListener("click", e => {
          e.preventDefault();
          pushPostseasonRecord(state.player, ps.stage, ps.round, myWonSeries && isFinalRound);
          state.pendingPostseason = null;
          saveGame();
          backdrop.remove();
          route("weekly");
        });
      }
      dialog.appendChild(btn);
    }
  }

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
  rerender();
}

function commitSeasonEvent(ev) {
  if (ev.rewardGranted) return;
  if (ev.handlerKey === "allStarLive") {
    mergeLiveGameStatsOnce(state.player, ev.result);
    applyAllStarReward(state.player);
  } else {
    applyIntlTournamentReward(state.player, ev.key, ev.year ?? state.gameDate?.year);
  }
  ev.rewardGranted = true;
  ev.status = "result";
}

function showSeasonEventModalIfNeeded(route) {
  const ev = nextPendingEvent();
  if (!ev || document.querySelector("[data-modal='seasonEvent']")) return;

  const allStar = ev.handlerKey === "allStarLive";
  if (!allStar && ev.handlerKey !== "intlTournamentLive") {
    clearPendingEvent();
    return;
  }

  if (!allStar && ev.status === "playing" && !ev.rewardGranted) {
    // 구버전의 미완료 국제대회 라이브 경기는 참가 선택으로 돌아간다.
    ev.status = "announce";
    delete ev.result;
    delete state.player.pendingTournamentGame;
  }
  if (state.settings?.skipFinalsModal || (!allStar && ev.rewardGranted)) {
    const alreadyGranted = ev.rewardGranted;
    commitSeasonEvent(ev);
    clearPendingEvent();
    if (ev._wasPaused != null) state.paused = ev._wasPaused;
    saveGame();
    if (!alreadyGranted) {
      pushToast(allStar
        ? t("weekly.allStarAutoDone")
        : t("weekly.intlTournamentAutoDone", { tournament: t("seasonEvent." + ev.key) }), "good");
    }
    if (nextPendingEvent()) showSeasonEventModalIfNeeded(route);
    return;
  }

  ev.status ??= "announce";
  ev._wasPaused ??= state.paused;
  const allStarMatchup = allStar && ev.status === "announce" && !ev.result
    ? createAllStarMatchup(state.player, state.league) : null;
  const allStarTeam = allStarMatchup && getPlayerTeam(allStarMatchup);
  const allStarRoles = allStarTeam ? decideRolesForGame(state.player, allStarTeam) : null;
  state.paused = true;
  saveGame();

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.dataset.modal = "seasonEvent";
  if (!allStar) backdrop.dataset.noDismiss = "1";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.position = "relative";
  dialog.style.maxWidth = "360px";
  const eventPrefix = allStar ? "seasonEvent.allStar" : `seasonEvent.${ev.key}`;
  const titleKey = eventPrefix + "Title";
  const descKey = eventPrefix + "AnnounceDesc";

  function dequeue() {
    if (nextPendingEvent() !== ev) return;
    clearPendingEvent();
    state.paused = ev._wasPaused;
    saveGame();
  }

  function closeAndContinue() {
    backdrop.remove();
    dequeue();
    route("weekly");
  }

  if (allStar) backdrop.addEventListener("nir:modal-close", dequeue, { once: true });

  function rerender() {
    dialog.replaceChildren(...dialog.querySelectorAll(".modal-close"));
    if (allStar && ev.status === "playing") {
      playLiveGame(dialog, ev.result, {
        titleText: t(titleKey),
        onComplete: result => {
          ev.result = result;
          commitSeasonEvent(ev);
          saveGame();
          rerender();
        },
      });
      return;
    }

    const h = document.createElement("h2");
    h.textContent = allStar ? t(titleKey) : t("seasonEvent.intlParticipationPrompt", { tournament: t(titleKey) });
    dialog.appendChild(h);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "primary";
    btn.style.cssText = "width:100%; padding:12px; font-weight:700;";
    if (!allStar || ev.status === "announce") {
      const desc = document.createElement("p");
      desc.className = "muted small";
      desc.style.cssText = "margin:0 0 12px; line-height:1.5;";
      const reason = getLocale() === "ko" ? ev.reasonKo : ev.reasonEn;
      if (allStar && reason) {
        const unbrokenReason = reason.split(" · ").map(part => part.replaceAll(" ", "\u00a0")).join(" · ");
        desc.textContent = t("seasonEvent.allStarSelectedDesc", { reason: unbrokenReason });
      } else {
        desc.textContent = t(descKey);
      }
      dialog.appendChild(desc);
    }

    if (!allStar) {
      btn.textContent = t("seasonEvent.intlAccept");
      btn.addEventListener("click", () => {
        if (nextPendingEvent() !== ev) return;
        commitSeasonEvent(ev);
        closeAndContinue();
      });
      const decline = document.createElement("button");
      decline.type = "button";
      decline.textContent = t("seasonEvent.intlDecline");
      decline.style.cssText = "width:100%; margin-top:6px; padding:12px;";
      decline.addEventListener("click", closeAndContinue);
      dialog.append(btn, decline);
      return;
    }

    if (ev.status === "announce") {
      if (allStarTeam || ev.result) {
        dialog.appendChild(renderRoleBox(state.player, gameParticipation(state.player, allStarTeam, allStarRoles, ev.result)));
      }
      btn.textContent = t("seasonEvent.allStarBtnPlay");
      btn.addEventListener("click", () => {
        if (ev.status !== "announce" || nextPendingEvent() !== ev) return;
        ev.result ??= simulateAllStarGame(state.player, state.league, { matchup: allStarMatchup, forcedRoles: allStarRoles });
        if (!ev.result) {
          commitSeasonEvent(ev);
          closeAndContinue();
          return;
        }
        ev.status = "playing";
        saveGame();
        rerender();
      });
    } else {
      const r = ev.result;
      const myEntry = r.home.team.isPlayerTeam ? r.home : r.away;
      const oppEntry = myEntry === r.home ? r.away : r.home;
      const tone = r.winner === myEntry.team.name ? "good" : "muted";
      dialog.appendChild(eventCut("eventAllstar"));

      const resCard = document.createElement("div");
      resCard.style.cssText = `background:var(--panel-2); border:1px solid var(--${tone}); border-radius:8px; padding:14px; margin-bottom:12px; text-align:center;`;
      const score = document.createElement("div");
      score.style.cssText = "font-size:18px; font-weight:700;";
      score.textContent = `${myEntry.team.name} ${myEntry.score} — ${oppEntry.score} ${oppEntry.team.name}`;
      resCard.appendChild(score);
      dialog.appendChild(resCard);

      const reward = document.createElement("div");
      reward.style.cssText = "background:var(--panel-2); border-radius:6px; padding:8px; margin-bottom:12px; font-size:11px;";
      reward.textContent = t(eventPrefix + "Reward");
      dialog.appendChild(reward);

      btn.textContent = t("seasonEvent.allStarBtnEnd");
      btn.addEventListener("click", closeAndContinue);
    }
    dialog.appendChild(btn);
  }

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
  rerender();
}

// 군 입대 모달 — 27세 + pro1/pro2 + 면제 자격 없음일 때 발동.
// 옵션 선택 시 applyMilitaryService 호출 + 다음 시즌 진행 callback.
function openMilitaryModal(player, onClose) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  // 닫기 금지 — 선택 없이 닫으면 시즌이 이미 진행된 상태에서 휴식기 모달이 재노출돼 이중 진행 위험.
  backdrop.dataset.noDismiss = "1";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.position = "relative";
  dialog.style.maxWidth = "340px";

  const h = document.createElement("h2");
  h.textContent = t("military.title");
  dialog.appendChild(h);

  dialog.appendChild(eventCut("eventMilitary"));   // 군 입대 컷

  const desc = document.createElement("p");
  desc.className = "muted small";
  desc.style.margin = "0 0 14px";
  desc.style.lineHeight = "1.5";
  desc.textContent = t("military.desc");
  dialog.appendChild(desc);

  for (const key of Object.keys(MILITARY_OPTIONS)) {
    const btn = document.createElement("button");
    btn.style.cssText = "display:block; width:100%; padding:10px; margin-bottom:6px; text-align:left; background:var(--panel-2); border:1px solid var(--border); color:inherit; font-family:inherit; cursor:pointer; border-radius:6px;";
    btn.innerHTML = `
      <div style="font-weight:700; color:var(--accent); font-size:13px">${t("military.option." + key)}</div>
      <div style="font-size:10px; color:var(--muted); margin-top:3px; line-height:1.4">${t("military.optionDesc." + key)}</div>
    `;
    btn.addEventListener("click", e => {
      e.preventDefault();
      applyMilitaryService(player, key);
      backdrop.remove();
      onClose();
    });
    dialog.appendChild(btn);
  }

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
}

// (옛 renderOffseasonPick / Proposal / Result / offseasonCategoryCard 는 휴식기 모달로 대체됨 — 제거)

const offseasonDeltaFormat = new Intl.NumberFormat("en", {
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
  useGrouping: false,
});

// 능력치 변경 1행 렌더 (휴식기 결과 표시용)
function renderChangeRow(c) {
  const row = document.createElement("div");
  row.style.display = "flex";
  row.style.justifyContent = "space-between";
  row.style.alignItems = "center";
  row.style.padding = "3px 0";
  row.style.fontSize = "13px";

  let labelText;
  let color;
  if (c.group === "meta" && c.stat === "fame") {
    labelText = t("offseason.fame");
    color = "var(--accent-2)";
  } else if (c.group === "batter") {
    labelText = `${t("weekly.catBatterShort")} ${t("stat." + c.stat)}`;
    color = "var(--accent)";
  } else if (c.group === "pitcher") {
    labelText = `${t("weekly.catPitcherShort")} ${t("stat." + c.stat)}`;
    color = "var(--accent-2)";
  } else {
    labelText = c.stat;
    color = "var(--muted)";
  }

  const name = document.createElement("span");
  name.textContent = labelText;
  name.style.color = color;

  const delta = document.createElement("span");
  const d = c.delta;
  delta.textContent = offseasonDeltaFormat.format(d);
  delta.style.color = d > 0 ? "var(--good)" : d < 0 ? "var(--bad)" : "var(--muted)";
  delta.style.fontWeight = "700";
  delta.style.fontVariantNumeric = "tabular-nums";

  row.appendChild(name);
  row.appendChild(delta);
  return row;
}
