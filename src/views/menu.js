// 메인 메뉴 + 캐릭터 생성 (이미지/레이더/캐릭터 자세 포함)
//
// i18n: 사용자 표시 문자열은 모두 t() 호출.
// 캐릭터 이름은 사용자 입력 그대로 저장 (locale 토글해도 변경되지 않음).

import { state, hasSave, loadGame, deleteSave, saveGame, resetState, getLocalSavedAt, pushToast } from "../state.js";
import { createPlayer, TALENTS } from "../systems/player.js";
import { startHighSchoolCareer, captureSeasonStartSnapshot, REGION_SCHOOL_MAP, regionForClub, pickWeeklyChallengeSchool } from "../systems/career.js";
import { consumeLoadoutForCharacter, loadRegressionMeta } from "../systems/regression.js";
import { getAchievementBonusTalentSlots, getTrophyGearById } from "../systems/achievements.js";
import { saveToCloud, loadFromCloud, getCloudSaveMeta } from "../cloud/cloudSave.js";
import { isSignedIn, isAnonymousUser, linkAnonToGoogle, signOutCloud } from "../cloud/auth.js";
import { createGameDate } from "../systems/tick.js";
import { t, getLocale } from "../i18n/index.js";
import { randomName } from "../data/names.js";
import { createImage } from "../assets/images.js";
import { sfx } from "../assets/audio.js";
import { resetWeeklyCarousel } from "./weekly.js";
import { getKboFanClubs, getClubById, getTeamPool, syncStateLocaleNames } from "../data/teams.js";
import { renderPlayerCardElement } from "../render/playerCard.js";
import { ensureRunRivals } from "../systems/rivals.js";
import { getWeeklyChallengeConfig, createSeededRng } from "../systems/shareAndChallenge.js";
import { checkSameNumberSuccession, applySameNumberSuccession } from "../systems/hallOfFame.js";
import { hasClubEmblemAsset, getClubEmblemAsset } from "../assets/manifest.js";
import { createNpcPortrait } from "../render/pixelPortrait.js";

export { regionForClub };

// 신규 게임 입력 상태 (라이브 갱신용)
// talents: 회귀 talentSlots 확장 시 추가 슬롯 키 — 첫번째는 draft.talent, 그 외는 talents[1..N].
const draft = {
  name: "",
  talent: "all_round",
  talents: ["all_round"],
  hand: "right",
  faceId: "f1",
  favoriteClubId: null,
  region: "seoul",
  jerseyNumber: 7,
  archetype: "two_way",
  skinTone: "medium",
  hair: "short_crop",
  accessory: "none",
  runConcept: "standard", // 2회차+ "이번 생 컨셉" ("standard" | "slugger_path" | "ace_path" | "twoway_legend")
};

const RUN_CONCEPTS = [
  { id: "standard",      ko: "표준 회귀",          en: "Standard",       mult: 1.0,  bonus: null },
  { id: "slugger_path",  ko: "🔥 거포의 길 (RP+20%)", en: "🔥 Slugger (+20% RP)", mult: 1.2,  bonus: { group: "batter", stat: "power", val: 4 } },
  { id: "ace_path",      ko: "⚡ 철완 에이스 (RP+20%)", en: "⚡ Ace (+20% RP)",    mult: 1.2,  bonus: { group: "pitcher", stat: "velocity", val: 4 } },
  { id: "twoway_legend", ko: "👑 이도류 전설 (RP+25%)", en: "👑 Two-Way (+25% RP)", mult: 1.25, bonus: { group: "batter", stat: "contact", val: 3, group2: "pitcher", stat2: "control", val2: 3 } },
];

// 회귀 메타 기준 현재 총 재능 슬롯 수 (기본 1 + 회차 업적 보너스 0~2 — 상점 구매 제거).
function totalTalentSlots() {
  if (!state.regression) loadRegressionMeta();
  const achSlots = getAchievementBonusTalentSlots(state.regression);
  return Math.min(5, 1 + achSlots);
}

// draft.talents 배열을 슬롯 수에 맞게 정규화 (부족 시 첫 항목 복제 / 초과 시 자르기).
function syncDraftTalents() {
  const n = totalTalentSlots();
  const list = [...draft.talents];
  // 첫번째는 draft.talent 와 항상 동기화
  list[0] = draft.talent;
  while (list.length < n) list.push(draft.talent);
  list.length = n;
  draft.talents = list;
}

// 이어하기 모달 — 한 번 닫으면 다시 안 뜸 (페이지 새로고침으로 리셋)
let loadModalDismissed = false;

// 클라우드 세이브 메타 캐시 — 세션당 1회 조회로 read 절감.
// null: 미조회 / undefined: 조회중 / { exists, clientLastSaved }
let cloudMetaCache = null;

// 상대 시간 ("3분 전", "어제", "2일 전") — 충돌 모달 표시용.
function relativeTime(ts) {
  if (!ts) return t("menu.unknownTime");
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1)  return t("menu.justNow");
  if (min < 60) return t("menu.minAgo", { n: min });
  const hr = Math.floor(min / 60);
  if (hr < 24)  return t("menu.hourAgo", { n: hr });
  const day = Math.floor(hr / 24);
  return t("menu.dayAgo", { n: day });
}

function isPortalEmbed() {
  try {
    if (window.self !== window.top) return true;
  } catch (_) {
    return true;
  }
  const host = (window.location && window.location.hostname) || "";
  return /gamemonetize|yandex|crazygames|poki/i.test(host);
}

// 시작(타이틀) 화면 — 인위적 로딩 지연 없이 즉시 타이틀 메뉴 노출 (H5 5초 훅 최적화).
export function renderStart(root, route) {
  root.innerHTML = "";
  buildStartMenu(root, route);
}

function ensureSpinnerStyle() {
  if (document.getElementById("spin-style")) return;
  const s = document.createElement("style");
  s.id = "spin-style";
  s.textContent =
    "@keyframes nir-spin{to{transform:rotate(360deg)}}" +
    "@keyframes nir-fade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}" +
    "@keyframes nir-idle{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}";
  document.head.appendChild(s);
}

function buildLoadingPhase(wrap) {
  ensureSpinnerStyle();
  const box = document.createElement("div");
  box.style.cssText = "display:flex; flex-direction:column; align-items:center; justify-content:center; gap:18px; min-height:60vh;";

  const title = document.createElement("div");
  title.textContent = t("app.logo");
  title.style.cssText = "font-size:30px; font-weight:800; color:var(--accent); letter-spacing:1px; animation:nir-fade .5s ease;";
  box.appendChild(title);

  const spin = document.createElement("div");
  spin.style.cssText = "width:34px; height:34px; border:3px solid var(--border); border-top-color:var(--accent); border-radius:50%; animation:nir-spin .8s linear infinite;";
  box.appendChild(spin);

  const txt = document.createElement("div");
  txt.className = "muted small";
  txt.textContent = t("menu.loading");
  box.appendChild(txt);

  wrap.appendChild(box);
}

function buildStartMenu(root, route) {
  ensureSpinnerStyle();

  // 풀스크린 컨테이너 — 배경 이미지 + 하단 버튼, view-root 를 정확히 채워 무스크롤.
  const screen = document.createElement("div");
  screen.className = "start-screen";

  // 1) 배경 이미지 (없으면 그라데이션 폴백). object-fit:cover 로 전면, <picture> 로 세로/가로 분기.
  const bg = createImage("titleHero", {
    alt: t("app.logo"),
    className: "start-bg",
    eager: true,
    fetchPriority: "high",
    // createImage 가 인라인으로 height:auto 를 주므로 imgStyle 로 width/height:100%+cover 를 덮어씀(인라인 우선).
    imgStyle: "width:100%; height:100%; object-fit:cover;",
    fallback: () => {
      const d = document.createElement("div");
      d.style.cssText = "position:absolute; inset:0; background:radial-gradient(120% 80% at 50% 0%, #1b2940 0%, #0e1116 70%);";
      return d;
    },
  });
  screen.appendChild(bg);

  // 2) 하단 가독성 오버레이
  const overlay = document.createElement("div");
  overlay.className = "start-overlay";
  screen.appendChild(overlay);

  // 3) 좌측(가로) / 상단(세로): 타이틀 + 클라우드/계정/초기화 유틸리티
  const heroCol = document.createElement("div");
  heroCol.className = "start-hero-col";

  const title = document.createElement("div");
  title.className = "start-title";
  const logo = document.createElement("div");
  logo.className = "logo-text";
  logo.textContent = t("app.logo");
  title.appendChild(logo);
  const tag = document.createElement("div");
  tag.className = "tagline";
  tag.textContent = t("menu.tagline");
  title.appendChild(tag);
  heroCol.appendChild(title);

  const portal = isPortalEmbed();
  if (!portal && isSignedIn()) {
    const cloudWrap = document.createElement("div");
    cloudWrap.className = "start-cloud-drawer";

    const isAnon = isAnonymousUser();
    const userLabel = isAnon
      ? (getLocale() === "ko" ? "클라우드 동기화 / Google 연동" : "Cloud Sync & Google Link")
      : (state.cloudUser?.displayName || state.cloudUser?.email || t("auth.signedInTitle"));

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "start-cloud-pill";
    toggleBtn.setAttribute("aria-expanded", "false");

    const cloudStrip = document.createElement("div");
    cloudStrip.className = "start-cloud-strip";
    cloudStrip.hidden = true;
    cloudStrip.appendChild(renderAuthPanel(route));
    cloudStrip.appendChild(renderCloudPanel(route));

    const syncLabel = () => {
      const open = !cloudStrip.hidden;
      toggleBtn.setAttribute("aria-expanded", String(open));
      toggleBtn.textContent = `☁️ ${userLabel} ${open ? "▴" : "▾"}`;
    };
    syncLabel();
    toggleBtn.addEventListener("click", () => {
      sfx("click");
      cloudStrip.hidden = !cloudStrip.hidden;
      syncLabel();
    });

    cloudWrap.appendChild(toggleBtn);
    cloudWrap.appendChild(cloudStrip);
    heroCol.appendChild(cloudWrap);
  }
  screen.appendChild(heroCol);

  // 4) 우측(가로) / 하단(세로): 핵심 게임 시작 메뉴
  const actions = document.createElement("div");
  actions.className = "start-actions";

  // 이어하기 + 새 게임 (없으면 1클릭 즉시 플레이 + 커스텀 생성)
  actions.appendChild(renderStartButtons(route));

  // 회귀 상점 진입 (적립 있을 때)
  const m = state.regression;
  if (m && (m.totalEarned > 0 || m.balance > 0 || m.runs > 0)) {
    actions.appendChild(renderShopEntryPanel(route));
  }

  screen.appendChild(actions);
  root.appendChild(screen);
}

// 시작 버튼 패널 — 세이브 있으면 이어하기 + 새 게임, 없으면 게임 시작.
function renderStartButtons(route) {
  const startPanel = document.createElement("section");
  startPanel.className = "panel";
  startPanel.style.padding = "12px";
  if (hasSave()) {
    const cont = button(t("menu.continueBtn"), "primary", () => {
      sfx("good");
      if (loadGame()) { syncStateLocaleNames(state, getLocale()); resetWeeklyCarousel(); route("weekly"); }
      else alert(t("cloud.loadFailed"));   // 세이브 손상 등으로 로드 실패 시 안내
    });
    cont.dataset.tutorialTarget = "start-quick";
    cont.style.cssText = "width:100%; padding:13px; font-size:16px; font-weight:700; margin-bottom:8px;";
    startPanel.appendChild(cont);
    const localTs = getLocalSavedAt();
    if (localTs) {
      const when = document.createElement("div");
      when.className = "muted small";
      when.style.cssText = "text-align:center; font-size:11px; margin-bottom:10px;";
      when.textContent = t("menu.lastSavedAt", { when: relativeTime(localTs) });
      startPanel.appendChild(when);
    }
    const fresh = button(t("menu.newGameBtn"), "", () => { sfx("click"); route("menu"); });
    fresh.id = "custom-create-btn";
    fresh.dataset.tutorialTarget = "start-create";
    fresh.style.cssText = "width:100%; padding:10px; font-size:13px;";
    startPanel.appendChild(fresh);
  } else {
    const quickBtn = button(t("menu.quickStartBtn"), "primary", () => {
      sfx("good");
      const name = randomName(getLocale()) || t("menu.defaultName");
      const loadout = consumeLoadoutForCharacter();
      syncDraftTalents();
      resetState();
      state.player = createPlayer({
        name,
        talent: "all_round",
        talents: draft.talents,
        hand: "right",
        faceId: "f1",
        favoriteClubId: null,
        region: draft.region || "seoul",
        startingStat: loadout.startingStat,
        traits: loadout.traits,
        relics: loadout.relics,
        relicLevels: loadout.relicLevels,
        carryoverGear: loadout.carryoverGear,
      });
      state.gameDate = createGameDate();
      startHighSchoolCareer(name, "all_round", null);
      ensureRunRivals(state);
      state.autoMode = "two_way";
      state.paused = false;
      resetWeeklyCarousel();
      saveGame();
      route("weekly");
    });
    quickBtn.dataset.tutorialTarget = "start-quick";
    quickBtn.style.cssText = "width:100%; padding:13px; font-size:16px; font-weight:700; margin-bottom:8px;";
    startPanel.appendChild(quickBtn);

    const customBtn = button(t("menu.customCreateBtn"), "", () => { sfx("click"); route("menu"); });
    customBtn.id = "custom-create-btn";
    customBtn.dataset.tutorialTarget = "start-create";
    customBtn.style.cssText = "width:100%; padding:10px; font-size:13px;";
    startPanel.appendChild(customBtn);
  }

  // 홈런 더비 + 이번 주 약팀 챌린지 — 가로 2열 배치로 높이 절약
  const subGrid = document.createElement("div");
  subGrid.className = "start-sub-grid";

  const derbyBtn = button(t("homerunDerby.title"), "gold", () => {
    sfx("good");
    route("homerunderby");
  });
  derbyBtn.id = "open-minigame-btn";
  derbyBtn.style.cssText = "width:100%; padding:9px 6px; font-size:11.5px; font-weight:700; line-height:1.2;";
  subGrid.appendChild(derbyBtn);

  const dreamBtn = button(getLocale() === "ko" ? "🏟️ 드림팀 도전" : "🏟️ Dream Team", "", () => {
    sfx("good");
    route("dreamteam");
  });
  dreamBtn.id = "open-dreamteam-btn";
  dreamBtn.style.cssText = "width:100%; padding:9px 6px; font-size:11.5px; font-weight:700; line-height:1.2;";
  subGrid.appendChild(dreamBtn);

  const wkCfg = getWeeklyChallengeConfig();
  const challengeClub = getClubById(wkCfg.clubId);
  const shortClubName = getLocale() === "ko"
    ? (challengeClub?.shortNameKo || challengeClub?.nameKo || "KBO")
    : (challengeClub?.shortNameEn || challengeClub?.nameEn || "KBO");
  const challengeLabel = getLocale() === "ko"
    ? `${t("v2.weeklyChallenge")} · ${shortClubName} #${wkCfg.jersey}`
    : `${t("v2.weeklyChallenge")} · ${shortClubName} #${wkCfg.jersey}`;
  const challengeBtn = button(challengeLabel, "", () => {
    sfx("good");
    const rng = createSeededRng(wkCfg.seed);
    const name = randomName(getLocale(), rng);
    const region = regionForClub(wkCfg.clubId);
    resetState();
    state.player = createPlayer({
      name,
      talent: wkCfg.role === "pitcher" ? "fireball" : wkCfg.role === "batter" ? "power" : "all_round",
      favoriteClubId: wkCfg.clubId,
      region,
      jerseyNumber: wkCfg.jersey,
      archetype: wkCfg.role === "pitcher" ? "fireballer" : wkCfg.role === "batter" ? "slugger" : "two_way",
      rng,
    });
    state.player.challengeThemeId = wkCfg.id;
    state.player.challengeWeekKey = wkCfg.isoWeekKey;
    state.player.challengeSeed = wkCfg.seed;
    state.player.challengeBonusMult = wkCfg.bonusMult ?? 1.25;
    state.player.challengeStartStatus = wkCfg.startStatus ?? null;
    state.player.isDevelopmental = wkCfg.startStatus === "developmental";
    state.gameDate = createGameDate();
    const schoolId = pickWeeklyChallengeSchool(challengeClub?.cityKo, region, getTeamPool("high", "ko"), rng);
    startHighSchoolCareer(name, state.player.talent, schoolId, rng);
    ensureRunRivals(state, rng);
    state.autoMode = wkCfg.role === "pitcher" ? "fireballer" : wkCfg.role === "batter" ? "slugger" : "two_way";
    state.paused = true;
    resetWeeklyCarousel();
    saveGame();
    route("weekly");
  });
  challengeBtn.id = "weekly-challenge-btn";
  challengeBtn.title = getLocale() === "ko" ? wkCfg.titleKo : wkCfg.titleEn;
  challengeBtn.style.cssText = "width:100%; padding:9px 6px; font-size:11.5px; font-weight:700; line-height:1.25; white-space:normal; word-break:keep-all;";
  subGrid.appendChild(challengeBtn);
  startPanel.appendChild(subGrid);

  return startPanel;
}

export function renderMenu(root, route) {
  root.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.id = "menu-create-stack";
  wrap.className = "stack";
  wrap.style.flex = "1 1 auto";
  wrap.style.minHeight = "0";

  wrap.appendChild(renderCreatePanel(route));
  root.appendChild(wrap);
}

function renderAuthPanel(route) {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px";

  const row = document.createElement("div");
  row.style.cssText = "display:flex; align-items:center; gap:8px;";

  const left = document.createElement("div");
  left.style.cssText = "flex:1; min-width:0;";

  const user = state.cloudUser;
  const isAnon = isAnonymousUser();

  const title = document.createElement("div");
  title.style.cssText = "font-weight:700; font-size:13px; margin-bottom:2px;";
  title.textContent = isAnon ? t("auth.anonymousTitle") : (user?.displayName ?? user?.email ?? t("auth.signedInTitle"));
  if (!isAnon) title.style.color = "var(--accent)";
  left.appendChild(title);

  const sub = document.createElement("div");
  sub.className = "muted small start-auth-desc";
  sub.style.cssText = "font-size:11px;";
  sub.textContent = isAnon ? t("auth.anonymousDesc") : (user?.email ?? "");
  left.appendChild(sub);

  row.appendChild(left);

  if (isAnon) {
    const linkBtn = document.createElement("button");
    linkBtn.type = "button";
    linkBtn.className = "primary";
    linkBtn.textContent = t("auth.linkGoogle");
    linkBtn.style.cssText = "padding:8px 12px; font-size:12px; font-weight:700; flex-shrink:0;";
    linkBtn.addEventListener("click", async () => {
      linkBtn.disabled = true;
      linkBtn.textContent = t("auth.linking");
      // popup 우선 — 성공 시 즉시 결과 반환되므로 여기서 리로드해 로그인 상태 반영.
      // 팝업이 막힌 환경에서만 redirect 폴백(result.redirecting)이라 페이지가 리로드된다.
      const result = await linkAnonToGoogle();
      if (result.redirecting) return;          // redirect 폴백 — 페이지 전환 대기.
      if (result.ok) {                          // popup 연동/로그인 성공.
        location.reload();
        return;
      }
      linkBtn.disabled = false;
      linkBtn.textContent = t("auth.linkGoogle");
      if (result.reason !== "cancelled") alert(t("auth.linkFailed"));   // 사용자가 닫은 경우는 조용히.
    });
    row.appendChild(linkBtn);
  } else {
    const signOutBtn = document.createElement("button");
    signOutBtn.type = "button";
    signOutBtn.textContent = t("auth.signOut");
    signOutBtn.style.cssText = "padding:8px 10px; font-size:11px; flex-shrink:0;";
    signOutBtn.addEventListener("click", async () => {
      if (!confirm(t("auth.confirmSignOut"))) return;
      signOutBtn.disabled = true;
      await signOutCloud();
      location.reload();
    });
    row.appendChild(signOutBtn);
  }

  panel.appendChild(row);
  return panel;
}

// 클라우드 저장 + 불러오기 패널 — 로그인 시 시작화면에 항상 노출.
//   저장: 로컬 세이브가 있을 때만 활성 (saveGame → saveToCloud, 1 write).
//   불러오기: 클라우드 → 로컬 덮어쓰기 후 새로고침. 로컬이 60초+ 더 새것이면 confirm.
function renderCloudPanel(route) {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px";

  // 익명(미로그인) 상태에서는 클라우드 저장 비활성 — 익명 uid 는 기기 종속이라 다른 기기에서 못 불러옴.
  // Google 로그인해야 기기 간 동기화가 되므로 저장 자체를 막는다.
  const anon = isAnonymousUser();

  const row = document.createElement("div");
  row.style.cssText = "display:grid; grid-template-columns:1fr 1fr; gap:8px;";

  // ☁️ 저장
  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.className = "primary";
  saveBtn.textContent = t("cloud.saveBtn");
  saveBtn.style.cssText = "padding:10px 8px; font-size:12px; font-weight:700;";
  saveBtn.disabled = !hasSave() || anon;
  saveBtn.addEventListener("click", async () => {
    if (anon) { alert(t("cloud.signInToSave")); return; }
    if (!hasSave()) { alert(t("cloud.noLocalSave")); return; }
    saveBtn.disabled = true;
    saveBtn.textContent = t("cloud.saving");
    saveGame();
    const r = await saveToCloud();
    if (r.ok) {
      cloudMetaCache = null;   // 메타 캐시 무효화 — 다음 비교가 최신 반영
      saveBtn.textContent = t("cloud.saveSuccess");
      setTimeout(() => { saveBtn.textContent = t("cloud.saveBtn"); saveBtn.disabled = false; }, 1600);
    } else {
      saveBtn.textContent = t("cloud.saveBtn");
      saveBtn.disabled = false;
      const reasonMap = {
        no_local_save: t("cloud.noLocalSave"),
        firebase_not_ready: t("cloud.notReady"),
        not_signed_in: t("cloud.notSignedIn"),
      };
      alert(reasonMap[r.reason] ?? t("cloud.saveFailed"));
    }
  });
  row.appendChild(saveBtn);

  // ☁️ 불러오기
  const loadBtn = document.createElement("button");
  loadBtn.type = "button";
  loadBtn.textContent = t("cloud.loadBtn");
  loadBtn.style.cssText = "padding:10px 8px; font-size:12px; font-weight:700;";
  loadBtn.addEventListener("click", async () => {
    // 로컬이 클라우드보다 명백히 더 새것이면(60초+) 덮어쓰기 confirm.
    const meta = cloudMetaCache ?? await getCloudSaveMeta();
    cloudMetaCache = meta;
    const localTs = getLocalSavedAt();
    if (meta?.exists && localTs && meta.clientLastSaved && localTs > meta.clientLastSaved + 60000) {
      if (!confirm(t("cloud.confirmOverwriteLocal"))) return;
    }
    loadBtn.disabled = true;
    loadBtn.textContent = t("cloud.loading");
    const result = await loadFromCloud();
    if (result.ok) {
      // 클라우드 → 로컬 기록 후, 새로고침만 하지 말고 바로 게임으로 진입.
      if (loadGame()) { syncStateLocaleNames(state, getLocale()); resetWeeklyCarousel(); route("weekly"); }
      else location.reload();   // 로드 실패 시에만 새로고침 폴백
    } else {
      loadBtn.disabled = false;
      loadBtn.textContent = t("cloud.loadBtn");
      const reasonMap = {
        not_found: t("cloud.notFound"),
        firebase_not_ready: t("cloud.notReady"),
        not_signed_in: t("cloud.notSignedIn"),
      };
      alert(reasonMap[result.reason] ?? t("cloud.loadFailed"));
    }
  });
  row.appendChild(loadBtn);

  panel.appendChild(row);

  // 익명이면 안내 — Google 로그인해야 기기 간 동기화/저장 가능.
  if (anon) {
    const hint = document.createElement("div");
    hint.className = "muted small";
    hint.style.cssText = "margin-top:6px; font-size:10.5px; line-height:1.3;";
    hint.textContent = t("cloud.signInHint");
    panel.appendChild(hint);
  }
  return panel;
}

function renderShopEntryPanel(route) {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px";

  const m = state.regression;

  const row = document.createElement("div");
  row.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px;";

  const left = document.createElement("div");
  left.style.cssText = "flex:1; min-width:0;";
  const title = document.createElement("div");
  title.style.cssText = "font-weight:700; font-size:13px; color:var(--accent); margin-bottom:2px;";
  title.textContent = t("shop.title");
  left.appendChild(title);
  const sub = document.createElement("div");
  sub.className = "muted small start-auth-desc";
  sub.style.cssText = "font-size:11px;";
  sub.textContent = t("regression.menuBalance", { balance: m.balance, runs: m.runs });
  left.appendChild(sub);
  row.appendChild(left);

  const btn = document.createElement("button");
  btn.className = "primary";
  btn.type = "button";
  btn.textContent = t("regression.enterShop");
  btn.style.cssText = "padding:10px 12px; font-size:12px; font-weight:700; flex-shrink:0;";
  btn.addEventListener("click", () => route("shop"));
  row.appendChild(btn);

  panel.appendChild(row);
  return panel;
}

function renderLoadModal(route) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.position = "relative";

  // 닫기 버튼 (X)
  const closeBtn = document.createElement("button");
  closeBtn.className = "modal-close";
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => {
    loadModalDismissed = true;
    backdrop.remove();
  });
  dialog.appendChild(closeBtn);

  const h = document.createElement("h2");
  h.textContent = t("menu.continueTitle");
  dialog.appendChild(h);

  const hint = document.createElement("p");
  hint.className = "muted small";
  hint.style.margin = "0 0 14px";
  hint.textContent = t("menu.continueHint");
  dialog.appendChild(hint);

  // 로컬 세이브 timestamp + 클라우드 비교 영역 (Phase C)
  const localSavedAt = getLocalSavedAt();
  const compareBox = document.createElement("div");
  compareBox.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:8px; margin-bottom:8px; font-size:11px; line-height:1.5;";

  const localLine = document.createElement("div");
  localLine.innerHTML = `<span class="muted">💾 ${t("menu.localSave")}:</span> <strong>${relativeTime(localSavedAt)}</strong>`;
  compareBox.appendChild(localLine);

  const cloudLine = document.createElement("div");
  cloudLine.dataset.tb = "cloud-line";
  cloudLine.innerHTML = `<span class="muted">☁️ ${t("menu.cloudSave")}:</span> <span class="muted">${t("cloud.loading")}</span>`;
  compareBox.appendChild(cloudLine);

  dialog.appendChild(compareBox);

  // 비동기 조회 — 1 read.
  if (isSignedIn()) {
    (cloudMetaCache !== null
      ? Promise.resolve(cloudMetaCache)
      : getCloudSaveMeta().then(m => { cloudMetaCache = m; return m; }))
      .then(m => {
        if (!m || !m.exists) {
          cloudLine.innerHTML = `<span class="muted">☁️ ${t("menu.cloudSave")}:</span> <span class="muted">${t("cloud.notFound")}</span>`;
          return;
        }
        const cloudWhen = relativeTime(m.clientLastSaved);
        let badge = "";
        if (localSavedAt && m.clientLastSaved) {
          if (m.clientLastSaved > localSavedAt + 60000) {
            badge = ` <span style="color:var(--good);">· ${t("menu.cloudNewer")}</span>`;
          } else if (localSavedAt > m.clientLastSaved + 60000) {
            badge = ` <span style="color:var(--accent);">· ${t("menu.localNewer")}</span>`;
          }
        }
        cloudLine.innerHTML = `<span class="muted">☁️ ${t("menu.cloudSave")}:</span> <strong>${cloudWhen}</strong>${badge}`;
      });
  } else {
    cloudLine.innerHTML = `<span class="muted">☁️ ${t("menu.cloudSave")}:</span> <span class="muted">${t("cloud.notSignedIn")}</span>`;
  }

  const loadBtn = button(t("menu.continueBtn"), "primary", () => {
    if (loadGame()) {
      loadModalDismissed = true;
      resetWeeklyCarousel();
      route("weekly");
    }
  });
  loadBtn.style.width = "100%";
  loadBtn.style.padding = "12px";
  loadBtn.style.fontSize = "15px";
  loadBtn.style.marginBottom = "8px";
  dialog.appendChild(loadBtn);

  // ☁️ 클라우드에서 불러오기 — Firebase 로그인 상태일 때만 노출.
  // 로컬 세이브를 덮어쓸 수 있으니 확인 모달.
  if (isSignedIn()) {
    const cloudBtn = button(t("cloud.loadBtn"), "", async () => {
      // 로컬이 클라우드보다 명백히 더 새것이면 (60초 이상) confirm.
      const meta = cloudMetaCache ?? await getCloudSaveMeta();
      const localTs = getLocalSavedAt();
      if (meta?.exists && localTs && meta.clientLastSaved && localTs > meta.clientLastSaved + 60000) {
        if (!confirm(t("cloud.confirmOverwriteLocal"))) return;
      }
      cloudBtn.disabled = true;
      cloudBtn.textContent = t("cloud.loading");
      const result = await loadFromCloud();
      if (result.ok) {
        location.reload();
      } else {
        cloudBtn.disabled = false;
        cloudBtn.textContent = t("cloud.loadBtn");
        const reasonMap = {
          not_found:    t("cloud.notFound"),
          not_signed_in: t("cloud.notSignedIn"),
          firebase_not_ready: t("cloud.notReady"),
        };
        alert(reasonMap[result.reason] ?? t("cloud.loadFailed"));
      }
    });
    cloudBtn.style.width = "100%";
    cloudBtn.style.padding = "10px";
    cloudBtn.style.fontSize = "13px";
    cloudBtn.style.marginBottom = "8px";
    dialog.appendChild(cloudBtn);
  }

  const delBtn = button(t("menu.deleteSave"), "danger", () => {
    showConfirmModal({
      title: t("menu.deleteSave"),
      message: t("menu.confirmDelete"),
      confirmLabel: t("menu.deleteSave"),
      cancelLabel: t("common.cancel"),
      danger: true,
      onConfirm: () => {
        deleteSave();
        loadModalDismissed = true;
        route("menu");
      },
    });
  });
  delBtn.style.width = "100%";
  delBtn.style.padding = "10px";
  delBtn.style.fontSize = "13px";
  dialog.appendChild(delBtn);

  backdrop.appendChild(dialog);

  // backdrop 클릭 시 닫기 (다이얼로그 내부 클릭은 통과)
  backdrop.addEventListener("click", e => {
    if (e.target === backdrop) {
      loadModalDismissed = true;
      backdrop.remove();
    }
  });

  return backdrop;
}

// 재사용 가능한 confirm 모달 — body 에 직접 append (다른 모달 위에 겹쳐 노출).
// 확인 클릭 시 onConfirm 실행 후 자기 자신만 제거 (배경 모달은 유지).
export function showConfirmModal({ title, message, confirmLabel, cancelLabel, danger, onConfirm }) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.position = "relative";

  const h = document.createElement("h2");
  h.textContent = title;
  dialog.appendChild(h);

  if (message) {
    const p = document.createElement("p");
    p.className = "muted small";
    p.style.margin = "0 0 14px";
    p.style.lineHeight = "1.4";
    p.textContent = message;
    dialog.appendChild(p);
  }

  const btnRow = document.createElement("div");
  btnRow.style.display = "grid";
  btnRow.style.gridTemplateColumns = "1fr 1fr";
  btnRow.style.gap = "8px";

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.textContent = cancelLabel ?? t("common.cancel");
  cancelBtn.style.padding = "12px";
  cancelBtn.style.fontSize = "14px";
  cancelBtn.addEventListener("click", () => backdrop.remove());

  const confirmBtn = document.createElement("button");
  confirmBtn.type = "button";
  confirmBtn.className = danger ? "danger" : "primary";
  confirmBtn.textContent = confirmLabel ?? t("common.confirm");
  confirmBtn.style.padding = "12px";
  confirmBtn.style.fontSize = "14px";
  confirmBtn.style.fontWeight = "700";
  confirmBtn.addEventListener("click", () => {
    backdrop.remove();
    onConfirm?.();
  });

  btnRow.appendChild(cancelBtn);
  btnRow.appendChild(confirmBtn);
  dialog.appendChild(btnRow);
  backdrop.appendChild(dialog);

  // backdrop 클릭 시 취소
  backdrop.addEventListener("click", e => {
    if (e.target === backdrop) backdrop.remove();
  });

  document.body.appendChild(backdrop);
}

function renderCreatePanel(route) {
  const panel = document.createElement("section");
  panel.className = "panel create-panel";
  panel.style.padding = "10px 12px";

  const headBar = document.createElement("div");
  headBar.style.cssText = "display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px; border-bottom:2px dashed #d6c39c; padding-bottom:4px;";
  const h = document.createElement("h2");
  h.textContent = t("menu.newGameTitle");
  h.style.cssText = "margin:0; font-size:15px; border-bottom:none; padding-bottom:0;";
  const back = button("← " + t("menu.backToStart"), "", () => route("start"));
  back.style.cssText = "font-size:11px; padding:3px 8px; flex-shrink:0;";
  headBar.appendChild(h);
  headBar.appendChild(back);
  panel.appendChild(headBar);

  // 스토리 대화형 온보딩 가이드 바 (최초 1회 자동 노출, 언제든 건너뛰기 가능)
  const storyKey = "nir_story_onboard_v1";
  let storyDismissed = false;
  try { storyDismissed = localStorage.getItem(storyKey) === "1"; } catch (_) {}
  const storyBar = document.createElement("div");
  storyBar.className = "story-onboarding-bar";
  storyBar.hidden = storyDismissed;
  let storyStep = 0;

  const grid = document.createElement("div");
  grid.className = "create-grid-desktop";

  const formCol = document.createElement("div");
  formCol.className = "stack create-form-col";
  formCol.style.gap = "6px";

  const topPair = document.createElement("div");
  topPair.className = "create-top-pair";
  topPair.appendChild(renderNameField());
  topPair.appendChild(renderHandField());
  formCol.appendChild(topPair);

  const regionEl = renderRegionSelector();
  const customEl = renderCustomRow();
  formCol.appendChild(regionEl);
  formCol.appendChild(customEl);
  if (totalTalentSlots() > 1) {
    formCol.appendChild(renderTalentField({ extraOnly: true }));
  }
  // 2회차+ "이번 생 컨셉" 1줄 선택 바
  if ((state.regression?.runs ?? 0) >= 1) {
    const isKoLoc = getLocale() === "ko";
    const cWrap = document.createElement("div");
    cWrap.className = "run-concept-bar";
    const cLbl = label(isKoLoc ? "이번 생 컨셉 (2회차+ 보너스)" : "Run Concept (2nd+ Run Bonus)");
    const cRow = document.createElement("div");
    cRow.style.cssText = "display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:4px;";
    for (const rc of RUN_CONCEPTS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `preset-cat-pill${draft.runConcept === rc.id ? " is-active" : ""}`;
      b.textContent = isKoLoc ? rc.ko : rc.en;
      b.addEventListener("click", () => {
        draft.runConcept = rc.id;
        for (const sib of cRow.querySelectorAll("button")) sib.classList.remove("is-active");
        b.classList.add("is-active");
      });
      cRow.appendChild(b);
    }
    cWrap.append(cLbl, cRow);
    formCol.appendChild(cWrap);
  }

  const previewCol = document.createElement("div");
  previewCol.className = "stack create-preview-col";
  previewCol.style.gap = "8px";

  const previewWrap = document.createElement("div");
  previewWrap.id = "preview-col";
  previewWrap.appendChild(renderPreview());
  previewCol.appendChild(previewWrap);

  const startBtn = button(t("menu.startBtn"), "primary", () => {
    try { localStorage.setItem(storyKey, "1"); } catch (_) {}
    const name = draft.name.trim() || t("menu.defaultName");
    syncDraftTalents();
    const loadout = state.regression
      ? consumeLoadoutForCharacter()
      : { startingStat: null, traits: [], relics: [] };
    resetState();
    state.player = createPlayer({
      name,
      talent: draft.talent,
      talents: draft.talents,
      hand: draft.hand,
      faceId: draft.faceId,
      favoriteClubId: null,
      region: draft.region || "seoul",
      jerseyNumber: draft.jerseyNumber,
      archetype: draft.archetype,
      skinTone: draft.skinTone,
      hair: draft.hair,
      accessory: draft.accessory,
      startingStat: loadout.startingStat,
      traits: loadout.traits,
      relics: loadout.relics,
      relicLevels: loadout.relicLevels,
      carryoverGear: loadout.carryoverGear,
    });
    state.gameDate = createGameDate();
    // P0-3: 미리보기에서 확정한 학교·초기 능력치를 시작 시 그대로 유지 (재추첨 불일치 제거)
    if (draft._previewSnapshot && draft._previewSnapshot.talent === draft.talent && draft._previewSnapshot.region === (draft.region || "seoul")) {
      if (draft._previewSnapshot.batter) state.player.batter = { ...draft._previewSnapshot.batter };
      if (draft._previewSnapshot.pitcher) state.player.pitcher = { ...draft._previewSnapshot.pitcher };
      state.player.clubId = draft._previewSnapshot.clubId;
    }
    startHighSchoolCareer(name, draft.talent, draft._previewSnapshot?.clubId || draft._previewSnapshot?.teamName || null);
    // 2회차+ "이번 생 컨셉" 적용 (RP 배수 + 소폭 시작 컨셉 스탯)
    const chosenConcept = RUN_CONCEPTS.find((c) => c.id === draft.runConcept);
    if ((state.regression?.runs ?? 0) >= 1 && chosenConcept && chosenConcept.id !== "standard") {
      state.player.challengeThemeId = chosenConcept.id;
      state.player.challengeBonusMult = chosenConcept.mult;
      if (chosenConcept.bonus) {
        const b = chosenConcept.bonus;
        if (b.group && b.stat && typeof state.player[b.group]?.[b.stat] === "number") {
          state.player[b.group][b.stat] = +(state.player[b.group][b.stat] + b.val).toFixed(1);
        }
        if (b.group2 && b.stat2 && typeof state.player[b.group2]?.[b.stat2] === "number") {
          state.player[b.group2][b.stat2] = +(state.player[b.group2][b.stat2] + b.val2).toFixed(1);
        }
      }
    }
    ensureRunRivals(state);
    const ARCHETYPE_TO_AUTOMODE = {
      two_way: "two_way",
      slugger: "slugger",
      technician: "contact",
      speedster: "speedster",
      fireballer: "fireballer",
      finesse_pit: "finesse",
    };
    state.autoMode = ARCHETYPE_TO_AUTOMODE[draft.archetype] || "two_way";
    state.paused = true;
    resetWeeklyCarousel();
    saveGame();
    route("weekly");
  });
  // 2슬롯 이상 재능 드롭다운에서 1재능과 동일한 값 선택 비활성화 및 중복 자동 해소
  const talentSelects = Array.from(formCol.querySelectorAll("select")).filter((sel) =>
    sel.options.length >= 3 && Array.from(sel.options).some((o) => o.value === draft.talent)
  );
  if (getLocale() === "ko") {
    const walker = document.createTreeWalker(formCol, NodeFilter.SHOW_TEXT);
    let tn;
    while ((tn = walker.nextNode())) {
      if (tn.nodeValue && /\bboost\b/i.test(tn.nodeValue)) {
        tn.nodeValue = tn.nodeValue.replace(/\bboost\s*가\b/gi, "성장 배율이").replace(/\bboost\b/gi, "성장 배율");
      }
    }
  }
  if (talentSelects.length > 1) {
    const enforceDistinctTalents = (triggerRefresh = false) => {
      const chosen = new Set();
      let mutated = false;
      talentSelects.forEach((sel, idx) => {
        for (const opt of Array.from(sel.options)) {
          if (!opt.value || opt.value === "none") continue;
          opt.disabled = idx > 0 && chosen.has(opt.value);
        }
        if (idx > 0 && sel.value && chosen.has(sel.value)) {
          const alt = Array.from(sel.options).find((o) => o.value && o.value !== "none" && !o.disabled);
          if (alt) {
            sel.value = alt.value;
            if (Array.isArray(draft.talents)) draft.talents[idx] = alt.value;
            mutated = true;
          }
        }
        if (sel.value && sel.value !== "none") {
          chosen.add(sel.value);
          if (idx === 0) draft.talent = sel.value;
          if (Array.isArray(draft.talents)) draft.talents[idx] = sel.value;
        }
      });
      syncDraftTalents();
      if (Array.isArray(draft.talents)) {
        draft.talents = [...new Set(draft.talents.filter(Boolean))];
      }
      if (mutated && triggerRefresh && typeof refreshPreview === "function") refreshPreview();
    };
    enforceDistinctTalents(false);
    for (const sel of talentSelects) {
      sel.addEventListener("change", () => enforceDistinctTalents(true));
    }
  }

  // 새 회차 시작 버튼 위쪽에 현재 장착된 회귀 특성·유물 요약 배지 표시
  const regMeta = state.regression;
  const eqTraits = Array.isArray(regMeta?.loadout?.traits) ? regMeta.loadout.traits : [];
  const eqRelics = Array.isArray(regMeta?.loadout?.relics) ? regMeta.loadout.relics : [];
  const eqStart = regMeta?.loadout?.startingStat ?? null;
  const eqGearId = regMeta?.loadout?.carryoverGear ?? null;
  const eqGear = eqGearId && (regMeta?.trophyGear ?? []).includes(eqGearId) ? getTrophyGearById(eqGearId) : null;
  if ((regMeta?.runs ?? 0) >= 1 || eqTraits.length > 0 || eqRelics.length > 0 || eqStart || eqGear) {
    const isKoBadge = getLocale() === "ko";
    const traitNames = eqTraits.map((k) => {
      const key = `trait.${k}.name`;
      const tr = t(key);
      return tr && tr !== key ? tr : k;
    });
    const relicNames = eqRelics.map((k) => {
      const key = `relic.${k}.name`;
      const rl = t(key);
      const lvl = regMeta?.permanentPurchases?.relicLevels?.[k] ?? 1;
      return `${rl && rl !== key ? rl : k} Lv.${lvl}`;
    });
    const badgeBox = document.createElement("div");
    badgeBox.className = "loadout-summary-badge";
    badgeBox.style.cssText = "padding:7px 10px; border-radius:8px; border:1.5px solid #4a3321; background:#fff4d6; font-size:11.5px; line-height:1.45; color:#2f1f14;";
    const parts = [];
    if (eqGear) parts.push((isKoBadge ? "🎒 계승 장비: " : "🎒 Gear: ") + (isKoBadge ? eqGear.nameKo : eqGear.nameEn));
    if (traitNames.length > 0) parts.push((isKoBadge ? "특성: " : "Traits: ") + traitNames.join(", "));
    if (relicNames.length > 0) parts.push((isKoBadge ? "유물: " : "Relics: ") + relicNames.join(", "));
    if (eqStart) parts.push((isKoBadge ? "시작보너스: " : "Start: ") + eqStart);
    if (parts.length > 0) {
      badgeBox.innerHTML = `<div style="font-weight:800; color:#1d522b; margin-bottom:2px;">${isKoBadge ? "⚡ 장착 중인 회귀 프리셋" : "⚡ Equipped Rebirth Loadout"}</div><div>${parts.join(" · ")}</div>`;
    } else {
      badgeBox.innerHTML = `<div style="font-weight:800; color:#b34700;">${isKoBadge ? "⚠️ 장착된 회귀 프리셋 없음 (회귀 상점에서 장착 가능)" : "⚠️ No Rebirth Loadout Equipped"}</div>`;
    }
    previewCol.appendChild(badgeBox);
  }

  startBtn.id = "create-start-btn";
  startBtn.dataset.tutorialTarget = "create-start";
  startBtn.style.width = "100%";
  startBtn.style.padding = "11px";
  startBtn.style.fontSize = "15px";
  previewCol.appendChild(startBtn);

  grid.appendChild(formCol);
  grid.appendChild(previewCol);

  // 스토리 대화형 온보딩 3스텝 렌더러 (감독 대사 흐름으로 이름 → 지역/재능 → 입부 안내)
  const focusGroups = [[topPair], [regionEl, customEl], [startBtn]];
  function renderStoryStep() {
    for (const grp of focusGroups) {
      for (const el of grp) el.classList.remove("story-focus-ring");
    }
    if (storyBar.hidden) return;
    const isKo = getLocale() === "ko";
    const nm = draft.name.trim() || (isKo ? "신입" : "Rookie");
    const steps = isKo
      ? [
          { spk: "야구부 감독", line: "눈을 뜨니 다시 고교 야구부 입부 첫날이군. 어이 신입, 먼저 네 이름을 적어라!" },
          { spk: "야구부 감독", line: `좋아 ${nm}! 마운드에 설 거냐, 타석에 설 거냐? 출신 지역과 포지션을 골라봐.` },
          { spk: "야구부 감독", line: "준비됐으면 게임 시작을 눌러라! 이번 생엔 9회말을 꼭 뒤집어 보자고." },
        ]
      : [
          { spk: "Coach", line: "Back to Day 1 of high school baseball! First, write down your name, rookie." },
          { spk: "Coach", line: `Alright ${nm}! Pick your hometown region and batting/pitching style below.` },
          { spk: "Coach", line: "All set? Hit Start Game and let's flip the 9th inning this time!" },
        ];
    const cur = steps[Math.min(storyStep, steps.length - 1)];
    const targets = focusGroups[Math.min(storyStep, focusGroups.length - 1)] || [];
    for (const el of targets) el.classList.add("story-focus-ring");

    storyBar.innerHTML = "";
    const coachPortrait = createNpcPortrait("coach", { size: 42, expressionKey: storyStep === 2 ? "victory" : "normal" });
    const txt = document.createElement("div");
    txt.className = "story-onboarding-text";
    txt.innerHTML = `<span class="story-onboarding-speaker">${cur.spk}</span>${cur.line}`;

    const acts = document.createElement("div");
    acts.className = "story-onboarding-actions";
    if (storyStep > 0) {
      const prevBtn = button(isKo ? "← 이전" : "← Back", "", () => {
        storyStep = Math.max(0, storyStep - 1);
        renderStoryStep();
      });
      prevBtn.style.cssText = "font-size:11px; padding:4px 8px;";
      acts.appendChild(prevBtn);
    }
    if (storyStep < steps.length - 1) {
      const nextBtn = button(isKo ? "다음 →" : "Next →", "primary", () => {
        storyStep++;
        renderStoryStep();
      });
      nextBtn.style.cssText = "font-size:11px; padding:4px 8px;";
      acts.appendChild(nextBtn);
    }
    const skipBtn = button(isKo ? "건너뛰기" : "Skip", "", () => {
      storyBar.hidden = true;
      for (const grp of focusGroups) {
        for (const el of grp) el.classList.remove("story-focus-ring");
      }
      try { localStorage.setItem(storyKey, "1"); } catch (_) {}
    });
    skipBtn.style.cssText = "font-size:11px; padding:4px 8px;";
    acts.appendChild(skipBtn);

    storyBar.append(coachPortrait, txt, acts);
  }
  panel.appendChild(storyBar);
  panel.appendChild(grid);
  renderStoryStep();
  return panel;
}

function renderRegionSelector() {
  const wrap = document.createElement("div");
  wrap.dataset.tutorialTarget = "dream-club-grid";
  wrap.dataset.regionSelector = "true";
  const isKo = getLocale() === "ko";
  wrap.appendChild(label(isKo ? "출신 지역 (지역 고교 배정)" : "Hometown Region (Local High School)"));
  const grid = document.createElement("div");
  grid.className = "club-grid";
  grid.setAttribute("role", "radiogroup");

  if (!draft.region || !REGION_SCHOOL_MAP[draft.region]) draft.region = "seoul";

  for (const [regionKey, info] of Object.entries(REGION_SCHOOL_MAP)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "club-chip";
    btn.dataset.region = regionKey;
    btn.setAttribute("aria-pressed", String(draft.region === regionKey));

    const txt = document.createElement("span");
    txt.style.overflow = "hidden";
    txt.style.textOverflow = "ellipsis";
    txt.style.whiteSpace = "nowrap";
    txt.textContent = isKo ? info.labelKo : info.labelEn;

    btn.appendChild(txt);
    btn.addEventListener("click", () => {
      draft.region = regionKey;
      for (const b of grid.children) {
        b.setAttribute("aria-pressed", String(b.dataset.region === regionKey));
      }
      sfx("click");
      refreshPreview();
    });
    grid.appendChild(btn);
  }
  wrap.appendChild(grid);
  return wrap;
}
function renderCustomRow() {
  syncDraftTalents();
  const wrap = document.createElement("div");
  wrap.className = "create-mid-row";
  const isKo = getLocale() === "ko";

  // Jersey number
  const numBox = document.createElement("div");
  numBox.appendChild(label(isKo ? "등번호" : "Jersey #"));
  const numInput = document.createElement("input");
  numInput.type = "number";
  numInput.min = "0";
  numInput.max = "129";
  numInput.value = String(draft.jerseyNumber);
  numInput.style.width = "100%";
  numInput.addEventListener("input", (e) => {
    const v = Math.max(0, Math.min(129, parseInt(e.target.value || "7", 10) || 0));
    draft.jerseyNumber = v;
    refreshPreview();
  });
  numBox.appendChild(numInput);

  // Archetype
  const archBox = document.createElement("div");
  archBox.appendChild(label(isKo ? "아키타입" : "Archetype"));
  const archSel = document.createElement("select");
  archSel.style.width = "100%";
  const archs = [
    ["two_way", isKo ? "이도류 에이스" : "Two-Way Ace"],
    ["slugger", isKo ? "거포 슬러거" : "Power Slugger"],
    ["technician", isKo ? "교타 테크니션" : "Contact Technician"],
    ["speedster", isKo ? "준족 리드오프" : "Speedster"],
    ["fireballer", isKo ? "파이어볼러" : "Fireballer"],
    ["finesse_pit", isKo ? "제구 마에스트로" : "Finesse Ace"],
  ];
  for (const [k, lbl] of archs) {
    const o = document.createElement("option");
    o.value = k;
    o.textContent = lbl;
    archSel.appendChild(o);
  }
  const ARCHETYPE_TO_TALENT = {
    two_way: "all_round",
    slugger: "power",
    technician: "contact",
    speedster: "speedster",
    fireballer: "fireball",
    finesse_pit: "finesse",
  };
  archSel.value = draft.archetype;
  archBox.appendChild(archSel);

  // Primary Talent Type (slot 0)
  const talentBox = document.createElement("div");
  talentBox.appendChild(label(t("menu.fieldTalent")));
  const primaryTalentSel = makeTalentSelect(0);
  talentBox.appendChild(primaryTalentSel);

  archSel.addEventListener("change", (e) => {
    draft.archetype = e.target.value;
    const mappedTalent = ARCHETYPE_TO_TALENT[draft.archetype];
    if (mappedTalent) {
      draft.talent = mappedTalent;
      if (Array.isArray(draft.talents) && draft.talents.length > 0) {
        draft.talents[0] = mappedTalent;
      } else {
        draft.talents = [mappedTalent];
      }
      if (primaryTalentSel && Array.from(primaryTalentSel.select.options).some((o) => o.value === mappedTalent)) {
        primaryTalentSel.select.value = mappedTalent;
        primaryTalentSel.syncDetail();
      }
    }
    refreshPreview();
  });

  wrap.appendChild(numBox);
  wrap.appendChild(archBox);
  wrap.appendChild(talentBox);
  return wrap;
}

function refreshPreview() {
  const col = document.getElementById("preview-col");
  if (!col) return;
  col.innerHTML = "";
  col.appendChild(renderPreview());
}

function renderPreview() {
  const regInfo = REGION_SCHOOL_MAP[draft.region || "seoul"] || REGION_SCHOOL_MAP.seoul;
  const hsId = regInfo.schoolIds?.[0] ?? "hs_seoul_01";
  const club = getClubById(hsId);
  const previewPlayer = createPlayer({
    name: draft.name || t("menu.defaultName"),
    talent: draft.talent,
    talents: draft.talents,
    hand: draft.hand,
    faceId: draft.faceId,
    favoriteClubId: null,
    region: draft.region || "seoul",
    jerseyNumber: draft.jerseyNumber,
    archetype: draft.archetype,
    skinTone: draft.skinTone,
    hair: draft.hair,
    accessory: draft.accessory,
  });
  previewPlayer.stage = "high";
  previewPlayer.clubId = hsId;
  previewPlayer.teamName = getLocale() === "ko" ? (club?.nameKo || "") : (club?.nameEn || "");
  draft._previewSnapshot = {
    talent: draft.talent,
    region: draft.region || "seoul",
    clubId: hsId,
    teamName: previewPlayer.teamName,
    batter: { ...previewPlayer.batter },
    pitcher: { ...previewPlayer.pitcher },
  };
  return renderPlayerCardElement({
    player: previewPlayer,
    club,
    nemesisCount: 0,
    locale: getLocale(),
  });
}

function renderNameField() {
  // 최초 진입 시 언어에 맞는 평범한 이름을 랜덤으로 미리 채워둠 (사용자가 지우고 바꿔도 됨).
  if (!draft.name) draft.name = randomName(getLocale());
  const wrap = document.createElement("div");
  wrap.appendChild(label(t("menu.fieldName")));
  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = t("menu.namePlaceholder");
  input.value = draft.name;
  input.style.width = "100%";
  input.addEventListener("input", e => {
    draft.name = e.target.value;
    refreshPreview();
  });
  wrap.appendChild(input);
  return wrap;
}

function renderHandField() {
  const wrap = document.createElement("div");
  wrap.appendChild(label(t("menu.fieldHand")));
  // 4개 한 줄 — 안드로이드 폭 (~360px) 에서도 4 cols 가능하도록 폰트/패딩 축소
  const row = document.createElement("div");
  row.style.display = "grid";
  row.style.gridTemplateColumns = "repeat(4, minmax(0, 1fr))";
  row.style.gap = "4px";
  const handKeys = ["right", "left", "mixed", "lefty_rb"];
  for (const val of handKeys) {
    const btn = document.createElement("button");
    btn.textContent = t("hand." + val);
    btn.style.fontSize = "12px";
    btn.style.padding = "6px 2px";
    btn.style.minWidth = "0";
    btn.style.whiteSpace = "nowrap";
    if (draft.hand === val) btn.classList.add("primary");
    btn.addEventListener("click", () => {
      draft.hand = val;
      for (const b of row.children) b.classList.remove("primary");
      btn.classList.add("primary");
      refreshPreview();
    });
    row.appendChild(btn);
  }
  wrap.appendChild(row);
  return wrap;
}

function renderTalentField({ extraOnly = false } = {}) {
  syncDraftTalents();
  const slots = totalTalentSlots();

  const wrap = document.createElement("div");
  if (!extraOnly) {
    wrap.appendChild(label(t("menu.fieldTalent")));
    wrap.appendChild(makeTalentSelect(0));
  }

  // 회귀 상점으로 슬롯 확장된 경우 추가 select 표시 (2..N)
  if (slots > 1) {
    const hint = document.createElement("div");
    hint.className = "muted small";
    hint.style.cssText = "font-size:10.5px; margin:2px 0;";
    hint.textContent = t("menu.extraTalentHint", { n: slots });
    wrap.appendChild(hint);
    for (let i = 1; i < slots; i++) {
      wrap.appendChild(makeTalentSelect(i));
    }
  }
  return wrap;
}

function makeTalentSelect(slotIdx) {
  const box = document.createElement("div");
  const select = document.createElement("select");
  select.style.cssText = "width:100%; margin-top:" + (slotIdx === 0 ? "0" : "4px") + ";";
  for (const [key, talent] of Object.entries(TALENTS)) {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = `${t("talent." + key)} — ${describeBoost(talent.boost, 3)}`;
    select.appendChild(opt);
  }
  select.value = draft.talents[slotIdx] ?? draft.talent;
  const detail = document.createElement("div");
  detail.style.cssText = "font-size:11px; opacity:0.75; margin-top:2px; line-height:1.3;";
  const syncDetail = () => {
    detail.textContent = describeBoost(TALENTS[select.value]?.boost ?? {}, Infinity);
  };
  syncDetail();
  select.addEventListener("change", e => {
    draft.talents[slotIdx] = e.target.value;
    if (slotIdx === 0) draft.talent = e.target.value;
    syncDetail();
    refreshPreview();
  });
  box.appendChild(select);
  box.appendChild(detail);
  box.select = select;
  box.syncDetail = syncDetail;
  return box;
}

function describeBoost(boost, limit = Infinity) {
  const entries = Object.entries(boost).filter(([, v]) => v > 1.0);
  if (entries.length === 0) return "";
  const isKo = getLocale() === "ko";
  if (entries.length > 3 && entries.every(([, v]) => v === entries[0][1])) {
    return isKo ? `전 능력치 ×${entries[0][1]}` : `All stats ×${entries[0][1]}`;
  }
  const sorted = entries.slice().sort((a, b) => b[1] - a[1]).slice(0, limit);
  const text = sorted.map(([k, v]) => `${t("stat." + k)} ×${v}`).join(", ");
  return text;
}

// ─────── 헬퍼 ───────
function panelEl(title) {
  const p = document.createElement("section");
  p.className = "panel";
  const h = document.createElement("h2");
  h.textContent = title;
  p.appendChild(h);
  return p;
}
function label(s) {
  const l = document.createElement("label");
  l.textContent = s;
  return l;
}
function button(text, cls = "", onClick) {
  const b = document.createElement("button");
  b.className = cls;
  b.textContent = text;
  b.addEventListener("click", onClick);
  return b;
}
