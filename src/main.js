// 부트스트랩 + 뷰 라우터
//
// i18n: 초기 진입 시 loadLocaleFromStorage 로 사용자 언어 복원, 토글 버튼으로 즉시 전환.
// 로케일 변경 시 모든 정적 chrome (logo/title/footer)와 현재 뷰를 재렌더한다.

import { ensureMasterDb } from "./data/dataLoader.js";
import { state, loadGame, hasSave, saveGame } from "./state.js";
import { renderMenu, renderStart } from "./views/menu.js";
import { renderWeekly } from "./views/weekly.js";
import { renderShop } from "./views/shop.js";
import { renderHomerunDerby } from "./views/homerunDerby.js";
import { renderDreamTeam } from "./views/dreamTeamView.js";
import { advanceOneDay } from "./systems/tick.js";
import { loadRegressionMeta } from "./systems/regression.js";
import { loadSettings, setSetting } from "./systems/settings.js";
import { syncStateLocaleNames } from "./data/teams.js";
import { initFirebase } from "./cloud/firebase.js";
import { initAuth } from "./cloud/auth.js";
import {
  t, loadLocaleFromStorage, getLocale, toggleLocale,
} from "./i18n/index.js";
import { hasClubEmblemAsset, getClubEmblemAsset } from "./assets/manifest.js";
import { formatKoreanMoney, isMlbCurrencyStage } from "./systems/economy.js";
import { openSettingsModal } from "./views/settingsModal.js";
import { initAudioUnlock, playBgm, stopBgm, sfx } from "./assets/audio.js";
import { preloadImages } from "./assets/images.js";
import { showInterstitialAd } from "./systems/ads.js";

// 뷰별 BGM 매핑 — 시작/메뉴는 menu, 상점/드림팀은 shop, 정규 시즌은 game, 홈런더비는 derby.
const VIEW_BGM = { start: "menu", menu: "menu", shop: "shop", dreamteam: "shop", weekly: "game", homerunderby: "derby" };

const VIEWS = {
  start: renderStart,
  menu: renderMenu,
  weekly: renderWeekly,
  shop: renderShop,
  homerunderby: renderHomerunDerby,
  dreamteam: renderDreamTeam,
};

function getRoot() {
  return document.getElementById("view-root");
}

const SPEED_PRESETS = [
  { label: "0.5x", ms: 1000 },
  { label: "1x",   ms: 500 },
  { label: "2x",   ms: 250 },
  { label: "4x",   ms: 125 },
];

function currentSpeedLabel() {
  const cur = state.tickSpeed ?? 500;
  const hit = SPEED_PRESETS.find(s => s.ms === cur);
  return hit ? hit.label : "1x";
}

// 정적 chrome (topbar 로고, 토글 버튼 라벨, footer 버전, document.title) 동기화
function updateChrome() {
  // 게임명은 푸터 오른쪽에 표시(헤더 로고 제거, 버전 문자열 미표시).
  const footerTitle = document.getElementById("footer-title");
  if (footerTitle) footerTitle.textContent = t("app.logo");
  const footerGuide = document.getElementById("footer-guide-link");
  if (footerGuide) footerGuide.textContent = getLocale() === "ko" ? "📖 공략" : "📖 Guide";
  const toggle = document.getElementById("locale-toggle");
  if (toggle) {
    toggle.textContent = "⚙";
    toggle.setAttribute("aria-label", t("settingsModal.title"));
  }
  const langQuick = document.getElementById("lang-quick-toggle");
  if (langQuick) {
    langQuick.textContent = getLocale() === "ko" ? "한/EN" : "EN/한";
    langQuick.setAttribute("aria-label", t("settingsModal.language"));
  }
  const gameActive = state.view === "weekly" && !!state.season && !!state.player
    && !state.career?.ended && state.player.stage !== "retire";
  const simControls = document.getElementById("topbar-sim-controls");
  if (simControls) simControls.hidden = !gameActive;
  const speedToggle = document.getElementById("speed-toggle");
  if (speedToggle) {
    speedToggle.hidden = true;
    speedToggle.disabled = !gameActive;
    speedToggle.textContent = currentSpeedLabel();
    speedToggle.setAttribute("aria-label", `${t("nav.speedAria")}: ${currentSpeedLabel()}`);
  }
  const curMs = state.tickSpeed ?? 500;
  for (const spBtn of document.querySelectorAll("[data-speed-ms]")) {
    const active = Number(spBtn.dataset.speedMs) === curMs;
    spBtn.classList.toggle("active", active);
    spBtn.setAttribute("aria-pressed", String(active));
    spBtn.disabled = !gameActive;
  }
  const pauseToggle = document.getElementById("pause-toggle");
  if (pauseToggle) {
    pauseToggle.disabled = !gameActive;
    pauseToggle.style.opacity = gameActive ? "1" : "0.45";
    pauseToggle.textContent = state.paused ? `▶ ${t("v2.playBtn")}` : `⏸ ${t("v2.pauseBtn")}`;
    pauseToggle.classList.toggle("is-paused-pulse", gameActive && !!state.paused);
    pauseToggle.setAttribute("aria-label", state.paused ? t("weekly.btnPlay") : t("weekly.btnPause"));
  }
  document.title = t("app.title");
  // 현재 locale 을 <html lang> 에 반영 (접근성/SEO — 한·영 병행 게임).
  document.documentElement.lang = getLocale();
  syncOrientToggleLabel();
  syncLandscapePromptVisibility();
}

function updateTopbar() {
  const el = document.getElementById("topbar-info");
  const gaugesEl = document.getElementById("topbar-hud-gauges");
  if (!el) return;
  if (state.player) {
    const p = state.player;
    // 단계별 level 라벨 — 고교/대학은 "{grade}학년", 프로·MLB 는 stageShort (1군/2군/A/AA/AAA/메이저).
    let level;
    if (p.stage === "high" || p.stage === "univ") {
      level = t("nav.gradeLabel", { grade: p.grade });
    } else if (p.stage === "retire") {
      level = t("nav.retiredLabel");
    } else {
      level = t("stageShort." + p.stage);
    }
    const clubKey = p.clubId || p.favoriteClubId;
    const emblemHtml = clubKey && hasClubEmblemAsset(clubKey)
      ? `<img class="pixel-canvas topbar-club-icon" src="${escapeHtml(getClubEmblemAsset(clubKey))}" width="18" height="18" alt="" />`
      : "";
    el.innerHTML = `${emblemHtml}<span class="topbar-info-text">${t("nav.topbarFormat", {
      name: `<strong>${escapeHtml(p.name)}</strong>`,
      team: escapeHtml(p.teamName ?? t("nav.teamPlaceholder")),
      level: escapeHtml(level),
      age: p.age,
    })}</span>`;

    if (gaugesEl) {
      const showGauges = state.view === "weekly" && !!state.season;
      gaugesEl.hidden = !showGauges;
      if (showGauges) {
        const curStam = Math.max(0, Math.round(p.stamina ?? 0));
        const maxStam = Math.max(1, Math.round(p.maxStamina ?? 100));
        const stamPct = Math.min(100, Math.round((curStam / maxStam) * 100));
        const stamTone = stamPct < 30 ? "bad" : stamPct < 55 ? "warn" : "good";
        const cond = Math.round(p.condition ?? 50);
        const condTone = cond > 70 ? "good" : cond < 30 ? "bad" : "mid";
        const isKo = getLocale() === "ko";
        const usesUsd = isMlbCurrencyStage(p.stage);
        const bal = Math.round(p.money ?? 0);
        const balanceLabel = usesUsd
          ? `${bal.toLocaleString()}${isKo ? "만$" : "0K$"}`
          : (isKo ? formatKoreanMoney(bal) : `${bal.toLocaleString()}0KW`);
        const yr = state.gameDate?.year ?? 1;
        const wk = (state.season?.weekIndex ?? 0) + 1;
        gaugesEl.innerHTML = `
          <span class="hud-chip hud-week">${isKo ? `${yr}년 ${wk}주차` : `Y${yr} W${wk}`}</span>
          <span class="hud-chip hud-stam" title="${escapeHtml(t("weekly.infoStamina"))}">
            <span class="hud-lbl">${isKo ? "체력" : "STA"}</span>
            <span class="hud-bar-track"><span class="hud-bar-fill tone-${stamTone}" style="width:${stamPct}%"></span></span>
            <span class="hud-val">${curStam}</span>
          </span>
          <span class="hud-chip hud-cond tone-${condTone}" title="${escapeHtml(t("weekly.infoCondition"))}">${isKo ? "컨디션" : "CND"} ${cond}</span>
          <span class="hud-chip hud-money">${escapeHtml(balanceLabel)}</span>
        `;
      } else {
        gaugesEl.innerHTML = "";
      }
    }
  } else {
    el.innerHTML = `<span class="topbar-brand-title">${escapeHtml(t("app.logo"))}</span>`;
    if (gaugesEl) {
      gaugesEl.hidden = true;
      gaugesEl.innerHTML = "";
    }
  }
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function updateFooter() {
  const el = document.getElementById("footer-status");
  if (!el) return;
  if (state.log && state.log.length > 0) {
    const recent = state.log[0];
    el.textContent = recent.msg;
  } else {
    el.textContent = "";
  }
}

function closeManagedModal(modal, reason) {
  if (modal.tagName === "DIALOG") {
    try { modal.close?.(reason); } catch (_) {}
  }
  modal.remove();
  modal.dispatchEvent(new Event("nir:modal-close"));
}

export function route(name, opts = {}) {
  // 같은 뷰 재렌더(매 tick, 자동훈련 등)에서는 스크롤 위치 유지.
  // 뷰가 실제로 바뀌었을 때만 상단으로 리셋.
  const isViewChange = state.view !== name;
  state.view = name;
  // 뷰가 실제로 바뀔 때, document.body 에 남은 모달 backdrop 제거.
  // 모달은 자기 버튼으로만 닫히므로, 브라우저/안드로이드 뒤로가기로 화면을 벗어나면
  // backdrop(position:fixed; inset:0; z-index:1000) 이 body 에 그대로 남아 다음 화면 전체
  // 클릭을 가로챈다(이어하기·새 게임 먹통). 뷰 전환 시점의 잔존 모달은 항상 스테일이므로 정리.
  //   - tick 재렌더(같은 뷰)는 건드리지 않아 경기 중 모달(결승/이벤트/훈련전환) 보존.
  //   - route() 반환 후 추가되는 모달(승격/강등 등)은 이 정리 이후라 보존.
  if (isViewChange) {
    for (const el of document.querySelectorAll("body > .modal-backdrop, dialog.nir-modal[open], body > dialog[open]")) {
      closeManagedModal(el, "route");
    }
    for (const toast of document.querySelectorAll("body > .kairo-toast")) toast.remove();
  }
  // 뷰 전환 시 BGM 곡 교체 (같은 곡이면 audio.js 가 무시).
  if (isViewChange && VIEW_BGM[name]) playBgm(VIEW_BGM[name]);
  const fn = VIEWS[name] ?? VIEWS.menu;
  const root = getRoot();
  fn(root, route, opts);
  updateChrome();
  updateTopbar();
  updateFooter();
  if (isViewChange) {
    // 스크롤은 #view-root 에서 일어나므로 그 컨테이너를 리셋.
    getRoot().scrollTo({ top: 0, behavior: "instant" });
  }
  if (!opts.fromTick && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("nir:route", { detail: { view: name, opts } }));
  }
}

// 실시간 진행 루프 (visibilitychange 및 광고 재생 시 자동 일시 중단하여 백그라운드 점프/CPU 낭비 방지)
let tickTimer = null;
let saveCounter = 0;
let adPaused = false;

function isPortalEmbed() {
  try {
    if (window.self !== window.top) return true;
  } catch (_) {
    return true;
  }
  const host = (window.location && window.location.hostname) || "";
  return /gamemonetize|yandex|crazygames|poki/i.test(host);
}

function stopTickTimer() {
  if (tickTimer) {
    clearTimeout(tickTimer);
    tickTimer = null;
  }
}

function scheduleTick() {
  stopTickTimer();
  if (document.hidden || adPaused) return;
  tickTimer = setTimeout(runTick, state.tickSpeed ?? 500);
}

function runTick() {
  tickTimer = null;
  if (document.hidden || adPaused) return;
  // 게임 진행 가능 조건
  if (state.view !== "weekly" || !state.player || !state.season) {
    scheduleTick();
    return;
  }
  if (state.paused || window.__tutorialActive || document.querySelector("dialog[open], body > .modal-backdrop")) {
    scheduleTick();
    return;
  }
  // 시즌 종료 시 자동 일시정지
  if (state.season.finished) {
    state.paused = true;
    route("weekly");
    scheduleTick();
    return;
  }
  advanceOneDay();
  // tick 자동 진행 시엔 fromTick 옵션으로 호출 — 타임바(일시정지/속도) 보존
  route("weekly", { fromTick: true });
  if (state.season.finished) {
    state.paused = true;
  }
  saveCounter++;
  if (saveCounter >= 10) {
    saveCounter = 0;
    saveGame();
  }
  scheduleTick();
}

function wireSettingsButton() {
  const btn = document.getElementById("locale-toggle");
  if (!btn) return;
  btn.addEventListener("click", () => openSettingsModal(route));
}

function setSimulationSpeed(ms) {
  state.tickSpeed = ms;
  setSetting("tickSpeed", ms);
  if (state.player && state.season) saveGame();
  updateChrome();
  if (!document.hidden) scheduleTick();
}

function wireSpeedButton() {
  const btn = document.getElementById("speed-toggle");
  if (btn) {
    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      const idx = SPEED_PRESETS.findIndex(s => s.ms === (state.tickSpeed ?? 500));
      const next = SPEED_PRESETS[(idx + 1) % SPEED_PRESETS.length];
      sfx("speed");
      setSimulationSpeed(next.ms);
    });
  }
  for (const pill of document.querySelectorAll("[data-speed-ms]")) {
    pill.addEventListener("click", () => {
      if (pill.disabled) return;
      const ms = Number(pill.dataset.speedMs);
      if (!Number.isFinite(ms)) return;
      sfx("speed");
      setSimulationSpeed(ms);
    });
  }
}

function getNativeAppControl() {
  return window.Capacitor?.Plugins?.NativeAppControl || null;
}

async function requestNativeOrientation(mode) {
  const plugin = getNativeAppControl();
  if (plugin?.setOrientation) {
    try {
      await plugin.setOrientation({ mode });
      return true;
    } catch (_) {}
  }
  if (window.AndroidOrientation?.setOrientation) {
    try {
      window.AndroidOrientation.setOrientation(mode);
      return true;
    } catch (_) {}
  }
  return false;
}

function requestNativeExit() {
  const plugin = getNativeAppControl();
  if (plugin?.exitApp) {
    try {
      plugin.exitApp();
      return true;
    } catch (_) {}
  }
  if (window.Capacitor?.Plugins?.App?.exitApp) {
    try {
      window.Capacitor.Plugins.App.exitApp();
      return true;
    } catch (_) {}
  }
  if (window.AndroidBridge?.exitApp) {
    try {
      window.AndroidBridge.exitApp();
      return true;
    } catch (_) {}
  }
  return false;
}

function syncOrientToggleLabel() {
  const btn = document.getElementById("orient-fs-toggle");
  if (!btn) return;
  const isLand = window.innerWidth >= window.innerHeight;
  const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  const isNativeAndroid = Boolean(getNativeAppControl()?.setOrientation || window.AndroidOrientation?.setOrientation);
  const isKo = getLocale() === "ko";
  if (isNativeAndroid) {
    btn.textContent = isLand ? (isKo ? "세로" : "Port") : (isKo ? "가로" : "Land");
  } else {
    btn.textContent = isLand ? (isFs ? (isKo ? "창모드" : "Exit FS") : "⛶") : (isKo ? "가로" : "Land");
  }
  btn.title = isKo
    ? (isLand ? (isFs ? "전체화면 해제" : "가로 전체화면") : "가로 전체화면 (주소창 숨김)")
    : (isLand ? (isFs ? "Exit Fullscreen" : "Fullscreen") : "Landscape Fullscreen");
}

function wireOrientFullscreenButton() {
  const btn = document.getElementById("orient-fs-toggle");
  if (!btn) return;
  syncOrientToggleLabel();
  window.addEventListener("resize", syncOrientToggleLabel);
  document.addEventListener("fullscreenchange", syncOrientToggleLabel);
  btn.addEventListener("click", async () => {
    const isLand = window.innerWidth >= window.innerHeight;
    const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (await requestNativeOrientation(isLand ? "portrait" : "landscape")) {
      setTimeout(syncOrientToggleLabel, 250);
      return;
    }
    try {
      if (isLand && isFs) {
        try { screen.orientation?.unlock?.(); } catch (_) {}
        if (document.exitFullscreen) await document.exitFullscreen().catch(() => {});
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } else {
        if (!isFs) {
          const el = document.documentElement;
          if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
          else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
        }
        if (screen.orientation?.lock) {
          await screen.orientation.lock("landscape").catch(() => {});
        }
      }
    } catch (_) {
      // iOS Safari 등 미지원 브라우저 폴백: 주소창 축소 유도
      try { window.scrollTo(0, 1); } catch (__) {}
    }
    syncOrientToggleLabel();
  });
}

function wireQuickLocaleButton() {
  const btn = document.getElementById("lang-quick-toggle");
  if (!btn) return;
  btn.addEventListener("click", () => {
    toggleLocale();
    syncStateLocaleNames(state, getLocale());
    updateChrome();
    updateTopbar();
    updateFooter();
    route(state.view ?? "start");
  });
}

function isKoreanBannerPreferred() {
  if (getLocale() === "ko") return true;
  try {
    if (!localStorage.getItem("ninthinning.locale.v1") && typeof navigator !== "undefined") {
      return String(navigator.language || "").toLowerCase().startsWith("ko");
    }
  } catch (_) {}
  return false;
}

function safeRotateText(key, koFallback, enFallback) {
  const val = t(key);
  if (!val || val === key || val.startsWith("v2.")) {
    return isKoreanBannerPreferred() ? koFallback : enFallback;
  }
  return val;
}

function syncLandscapePromptVisibility() {
  const banner = document.getElementById("landscape-prompt-banner");
  if (!banner) return;
  let ack = false;
  try { ack = sessionStorage.getItem("nir_portrait_ack") === "1"; } catch (_) {}
  const isPortraitPhone = window.innerHeight > window.innerWidth && window.innerWidth < 640;
  banner.hidden = !isPortraitPhone || ack || Boolean(window.__tutorialActive);
  if (!banner.hidden) {
    const titleEl = banner.querySelector(".landscape-prompt-title");
    const descEl = banner.querySelector(".landscape-prompt-desc");
    const fsBtn = banner.querySelector("#try-landscape-fullscreen-btn");
    const contBtn = banner.querySelector("#dismiss-landscape-prompt");
    const titleStr = safeRotateText("v2.rotateTitle", "가로 화면 권장", "Landscape View Recommended");
    banner.setAttribute("aria-label", titleStr);
    if (titleEl) titleEl.textContent = titleStr;
    if (descEl) descEl.textContent = safeRotateText("v2.rotateDesc", "스마트폰을 가로로 돌리면 구장과 3단 작전판이 한눈에 펼쳐집니다.", "Turn your phone sideways for the 3-column stadium view.");
    if (fsBtn) fsBtn.textContent = safeRotateText("v2.rotateFullscreen", "가로 전체화면 전환", "Fullscreen Landscape");
    if (contBtn) contBtn.textContent = safeRotateText("v2.rotateContinue", "세로 화면으로 계속", "Continue in Portrait");
  }
}

function setupLandscapePrompt() {
  if (document.getElementById("landscape-prompt-banner")) return;
  const banner = document.createElement("aside");
  banner.id = "landscape-prompt-banner";
  banner.className = "landscape-prompt-banner";
  banner.setAttribute("role", "region");
  banner.setAttribute("aria-label", t("v2.rotateTitle"));
  banner.hidden = true;
  banner.innerHTML = `
    <div class="landscape-prompt-card">
      <div class="landscape-prompt-badge">16:9</div>
      <div class="landscape-prompt-copy">
        <div class="landscape-prompt-title"></div>
        <div class="landscape-prompt-desc"></div>
      </div>
      <div class="landscape-prompt-actions">
        <button type="button" id="try-landscape-fullscreen-btn" class="primary"></button>
        <button type="button" id="dismiss-landscape-prompt"></button>
      </div>
    </div>
  `;
  const app = document.getElementById("app") || document.body;
  app.prepend(banner);

  banner.querySelector("#try-landscape-fullscreen-btn")?.addEventListener("click", async () => {
    if (await requestNativeOrientation("landscape")) {
      setTimeout(syncLandscapePromptVisibility, 250);
      return;
    }
    try {
      if (navigator.userActivation && !navigator.userActivation.isActive) return;
      await document.documentElement.requestFullscreen?.({ navigationUI: "hide" });
      await screen.orientation?.lock?.("landscape")?.catch?.(() => {});
    } catch (_) {}
    syncLandscapePromptVisibility();
  });
  banner.querySelector("#dismiss-landscape-prompt")?.addEventListener("click", () => {
    try { sessionStorage.setItem("nir_portrait_ack", "1"); } catch (_) {}
    banner.hidden = true;
  });
  window.addEventListener("resize", syncLandscapePromptVisibility, { passive: true });
  window.addEventListener("orientationchange", syncLandscapePromptVisibility, { passive: true });
  window.addEventListener("nir:tutorial-state", syncLandscapePromptVisibility);
  syncLandscapePromptVisibility();
}

function wirePauseButton() {
  const btn = document.getElementById("pause-toggle");
  if (!btn) return;
  btn.addEventListener("click", () => {
    if (btn.disabled) return;
    state.paused = !state.paused;
    updateChrome();
    const sched = document.querySelector("[data-keep='schedule'] [data-tb='paused-banner']");
    if (sched) sched.hidden = !state.paused || !!state.season?.finished;
  });
}

function wireKeyboardShortcuts() {
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;

    const modals = document.querySelectorAll("body > .modal-backdrop, dialog.nir-modal[open], body > dialog[open]");
    if (e.key === "Escape" && modals.length > 0) {
      const top = modals[modals.length - 1];
      if (top.dataset.noDismiss == null) {
        e.preventDefault();
        closeManagedModal(top, "escape");
      }
      return;
    }
    if (modals.length > 0 || document.querySelector("dialog[open]")) return;

    const gameActive = state.view === "weekly" && !!state.season && !!state.player && !state.season.finished;
    if (!gameActive) return;

    if (e.code === "Space") {
      e.preventDefault();
      state.paused = !state.paused;
      sfx("click");
      updateChrome();
    } else if (e.key === "1" || e.key === "2" || e.key === "3" || e.key === "4") {
      const preset = SPEED_PRESETS[Number(e.key) - 1];
      if (preset) {
        e.preventDefault();
        sfx("speed");
        setSimulationSpeed(preset.ms);
      }
    }
  });
}

function wireVisibilityPause() {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopTickTimer();
    } else {
      scheduleTick();
    }
  });
}

// "맨 위로" floating 버튼 — 스크롤이 일정 임계 이상이면 표시.
function setupScrollTopButton() {
  const btn = document.createElement("button");
  btn.className = "scroll-top";
  btn.type = "button";
  btn.textContent = "↑";
  btn.setAttribute("aria-label", "Scroll to top");
  const scroller = getRoot();   // 스크롤 컨테이너 = #view-root
  btn.addEventListener("click", () => {
    scroller.scrollTo({ top: 0, behavior: "smooth" });
  });
  document.body.appendChild(btn);

  const THRESHOLD = 200;
  let ticking = false;
  function update() {
    if (scroller.scrollTop > THRESHOLD) btn.classList.add("visible");
    else btn.classList.remove("visible");
    ticking = false;
  }
  scroller.addEventListener("scroll", () => {
    if (!ticking) {
      requestAnimationFrame(update);
      ticking = true;
    }
  }, { passive: true });
  // 초기 상태 갱신
  update();
}

// 모달 뒤로가기/닫기 관리 — body 에 붙는 .modal-backdrop 을 MutationObserver 로 감시.
//  (1) 모달이 열리면 history 트랩을 쌓아 안드로이드/브라우저 "뒤로가기" 가 앱을 나가지 않고
//      최상단 모달만 닫게 한다. (옛 버그: 오퍼 모달에서 뒤로가기 → 모달이 body 에 남아
//      시작화면 전체 클릭을 가로채 이어하기/새 게임 먹통.)
//  (2) 닫기(×) 버튼이 없는 모달엔 자동 주입. data-no-dismiss 모달(예: 군 입대)은 제외.
function setupModalManager() {
  const openModals = () => document.querySelectorAll("body > .modal-backdrop, dialog.nir-modal[open], body > dialog[open]");
  const topModal = () => { const m = openModals(); return m.length ? m[m.length - 1] : null; };

  function injectCloseButton(backdrop) {
    if (backdrop.dataset.noDismiss != null) return;
    // 이미 닫기 버튼이 있으면(예: 설정 모달) 추가 안 함.
    if (backdrop.querySelector(".modal-close")) return;
    // backdrop 에 직접 붙인다 — 모달이 rerender 로 dialog.innerHTML 을 비워도 닫기 버튼이 살아남도록.
    // (position:absolute 로 flex 흐름에서 빼고 오버레이 우상단 고정.)
    const x = document.createElement("button");
    x.className = "modal-close";
    x.type = "button";
    x.setAttribute("aria-label", "Close");
    x.textContent = "×";
    x.style.cssText = "position:absolute; top:max(14px, env(safe-area-inset-top, 0px)); right:max(16px, env(safe-area-inset-right, 0px)); z-index:2;";
    x.addEventListener("click", () => closeManagedModal(backdrop, "dismiss"));
    backdrop.appendChild(x);
  }

  let guardArmed = false;
  let isExitingApp = false;

  const armBackGuard = () => {
    if (guardArmed) return;
    try {
      history.pushState({ nirBackGuard: true }, "", location.href);
      guardArmed = true;
    } catch (_) {}
  };

  armBackGuard();
  window.addEventListener("pointerdown", armBackGuard, { once: true, passive: true });

  new MutationObserver(mutations => {
    for (const m of mutations) {
      if (m.type === "childList") {
        for (const node of m.addedNodes) {
          if (node.nodeType === 1 && node.classList?.contains("modal-backdrop")) injectCloseButton(node);
        }
      }
    }
  }).observe(document.body, { childList: true });

  function closeExitGuardModal() {
    const dlg = document.getElementById("app-exit-guard-modal");
    if (!dlg) return;
    try { if (dlg.open && typeof dlg.close === "function") dlg.close("cancel"); } catch (_) {}
    dlg.remove();
  }

  function openExitGuardModal() {
    if (document.getElementById("app-exit-guard-modal")) return;
    const isKo = getLocale() === "ko";
    const onTitle = state.view === "start";
    const dlg = document.createElement("dialog");
    dlg.id = "app-exit-guard-modal";
    dlg.className = "nir-modal";
    dlg.dataset.noDismiss = "1";
    dlg.style.cssText = [
      "padding:0",
      "border:none",
      "background:transparent",
      "max-width:min(340px,92vw)",
      "width:min(340px,92vw)",
      "overflow:visible",
    ].join(";");

    const titleText = isKo ? "게임을 종료할까요?" : "Exit Game?";
    const descText = isKo ? "현재 진행 데이터는 자동 저장됩니다." : "Your current progress is saved automatically.";
    const resumeText = isKo ? "계속하기" : "Continue";
    const mainText = isKo ? "메인화면 가기" : "Main Menu";
    const exitText = isKo ? "게임 끄기" : "Exit Game";

    dlg.innerHTML = `
      <div style="background:#18241b; border:3px solid #4c7a53; border-radius:12px; padding:20px 18px; color:#f4f7f2; text-align:center; box-shadow:0 14px 36px rgba(0,0,0,.62);">
        <div style="font-size:17px; font-weight:700; margin-bottom:8px;">${titleText}</div>
        <div style="font-size:13px; color:#bfd0c2; margin-bottom:18px; line-height:1.45;">${descText}</div>
        <div style="display:flex; flex-direction:column; gap:9px;">
          <button type="button" data-act="resume" style="padding:11px 14px; border-radius:8px; border:none; background:#2e7d32; color:#fff; font-size:14px; font-weight:700; cursor:pointer;">${resumeText}</button>
          ${onTitle ? "" : `<button type="button" data-act="main" style="padding:11px 14px; border-radius:8px; border:1px solid #5c7a62; background:#243528; color:#fff; font-size:14px; font-weight:600; cursor:pointer;">${mainText}</button>`}
          <button type="button" data-act="exit" style="padding:11px 14px; border-radius:8px; border:none; background:#c62828; color:#fff; font-size:14px; font-weight:700; cursor:pointer;">${exitText}</button>
        </div>
      </div>
    `;

    dlg.addEventListener("cancel", (e) => {
      e.preventDefault();
      closeExitGuardModal();
    });
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) {
        closeExitGuardModal();
        return;
      }
      const act = e.target.closest("button")?.dataset?.act;
      if (!act) return;
      if (act === "resume") {
        closeExitGuardModal();
      } else if (act === "main") {
        state.paused = true;
        if (state.player && state.season) {
          try { saveGame(); } catch (_) {}
        }
        closeExitGuardModal();
        route("start");
      } else if (act === "exit") {
        if (state.player && state.season) {
          try { saveGame(); } catch (_) {}
        }
        isExitingApp = true;
        closeExitGuardModal();
        if (!requestNativeExit()) {
          try { window.close(); } catch (_) {}
          try { history.go(-history.length); } catch (_) {}
          setTimeout(() => {
            isExitingApp = false;
            guardArmed = false;
            armBackGuard();
          }, 250);
        }
      }
    });

    document.body.appendChild(dlg);
    try {
      if (typeof dlg.showModal === "function") dlg.showModal();
      else dlg.setAttribute("open", "");
    } catch (_) {
      dlg.setAttribute("open", "");
    }
  }

  function handleBackAction() {
    if (window.__tutorialActive) {
      if (typeof window.__closeTutorial === "function") {
        window.__closeTutorial();
      } else {
        document.querySelector("#kairo-tut-backdrop .kairo-tut-skipall")?.click();
      }
      return;
    }
    if (document.getElementById("app-exit-guard-modal")) {
      closeExitGuardModal();
      return;
    }
    const m = topModal();
    if (m) {
      if (m.dataset.noDismiss != null) return;
      closeManagedModal(m, "popstate");
      return;
    }
    openExitGuardModal();
  }

  window.addEventListener("nir:native-back", () => {
    handleBackAction();
  });

  window.addEventListener("popstate", () => {
    if (isExitingApp) return;
    try { history.pushState({ nirBackGuard: true }, "", location.href); } catch (_) {}
    handleBackAction();
  });
}

// 초기 진입
async function init() {
  loadLocaleFromStorage();
  try {
    state.masterDb = await ensureMasterDb();
  } catch (e) {
    console.warn("masterDb load failed, falling back to legacy pools", e);
  }
  loadSettings();
  loadRegressionMeta();
  // Firebase Auth/Firestore 부팅 — 포털 iframe 임베드 환경에서는 팝업 차단/검수 준수를 위해 스킵.
  if (!isPortalEmbed() && initFirebase()) {
    // 인증 상태가 늦게 도착하면(첫 익명 로그인 등) 시작화면을 다시 그려 로그인 카드를 노출.
    initAuth(() => { if (state.view === "start") route("start"); });
  }
  updateChrome();
  wireSettingsButton();
  wireOrientFullscreenButton();
  wireQuickLocaleButton();
  setupLandscapePrompt();
  wireSpeedButton();
  wirePauseButton();
  wireKeyboardShortcuts();
  wireVisibilityPause();
  setupScrollTopButton();
  setupModalManager();  // 뒤로가기로 모달 닫기 + 닫기(×) 버튼 자동 주입
  initAudioUnlock();   // 첫 사용자 제스처에 오디오 unlock
  preloadImages();     // preload=true 이미지 미리 받기 (없으면 조용히 실패)
  // 모든 버튼 클릭에 효과음(위임) + 모달 통과 클릭 차단.
  // 통과 클릭: 모달이 pointerdown 으로 닫히면, 같은 탭의 click 이 뒤에 드러난 요소(예: 훈련 버튼)에
  //   떨어져 의도치 않게 눌린다. pointerdown 이 모달 안에서 시작됐는데 click 이 모달 밖이면 그 click 을 무시.
  let pdInModal = false;
  document.addEventListener("pointerdown", e => {
    pdInModal = !!e.target?.closest?.(".modal-backdrop, dialog.nir-modal");
    const btn = e.target?.closest?.("button");
    if (btn && !btn.disabled) sfx("click");
  }, true);
  document.addEventListener("click", e => {
    if (pdInModal && !e.target?.closest?.(".modal-backdrop, dialog.nir-modal")) {
      e.stopPropagation();
      e.preventDefault();
    }
    pdInModal = false;
  }, true);
  // 광고(GameMonetize/Yandex) 동안 BGM + 틱 루프 일시정지/복귀.
  const pauseForAd = () => {
    adPaused = true;
    stopTickTimer();
    try { stopBgm(); } catch (_) {}
  };
  const resumeAfterAd = () => {
    adPaused = false;
    try { if (VIEW_BGM[state.view]) playBgm(VIEW_BGM[state.view]); } catch (_) {}
    if (!document.hidden) scheduleTick();
  };
  window.__adPause = pauseForAd;
  window.__adResume = resumeAfterAd;
  window.addEventListener("gm-sdk-event", (e) => {
    const name = e?.detail?.name;
    if (name === "SDK_GAME_PAUSE") pauseForAd();
    else if (name === "SDK_GAME_START") resumeAfterAd();
  });
  route("start");
  scheduleTick();
  // 프리롤 광고는 브라우저 자동재생 차단을 피하기 위해 첫 사용자 클릭 시(index.html) 1회 실행.
}

document.addEventListener("DOMContentLoaded", init);

// 디버그용 노출
window.__gameState = state;
window.__route = route;
window.__updateHudChrome = () => {
  updateChrome();
  updateTopbar();
};
window.__setSimulationSpeed = setSimulationSpeed;
