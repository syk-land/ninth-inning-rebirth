// 전역 설정 모달 — topbar 의 ⚙ 버튼이 토글.
// 내용: 배속 / 일시정지 (게임 중일 때만 활성) + 언어 토글.
//
// 어디서든 호출 가능: openSettingsModal(route). closeSettingsModal() 로 닫음.
// 모달 외부 클릭 또는 X 버튼으로도 닫힘.

import { state, saveGame, resetAllData } from "../state.js";
import { t, toggleLocale, localeToggleLabel, getLocale } from "../i18n/index.js";
import { syncStateLocaleNames } from "../data/teams.js";
import { setSetting, getSetting } from "../systems/settings.js";
import { applyAudioSettings, sfx } from "../assets/audio.js";
import { isSignedIn } from "../cloud/auth.js";
import { deleteFromCloud } from "../cloud/cloudSave.js";
import { showConfirmModal } from "./menu.js";

const SPEEDS = [
  { label: "0.5x", ms: 1000 },
  { label: "1x",   ms: 500 },
  { label: "2x",   ms: 250 },
  { label: "4x",   ms: 125 },
];

let backdrop = null;

export function openSettingsModal(route) {
  if (backdrop && backdrop.isConnected) return;  // 중복 방지
  backdrop = null;

  backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";

  const dialog = document.createElement("div");
  dialog.className = "modal-dialog settings-dialog";
  dialog.style.position = "relative";
  dialog.style.maxWidth = "340px";

  // 닫기 (X)
  const closeBtn = document.createElement("button");
  closeBtn.className = "modal-close";
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", closeSettingsModal);
  dialog.appendChild(closeBtn);

  const h = document.createElement("h2");
  h.style.cssText = "margin:0 0 14px;";
  h.textContent = t("settingsModal.title");
  dialog.appendChild(h);

  // 1) 게임 진행 — 배속만. 일시정지/재생은 topbar 의 ⏸/▶ 아이콘으로 분리됨.
  const gameActive = state.view === "weekly" && !!state.season && !!state.player;

  const gameSection = document.createElement("section");
  gameSection.style.marginBottom = "16px";

  const gameTitle = document.createElement("div");
  gameTitle.className = "muted small";
  gameTitle.style.cssText = "font-size:11px; margin-bottom:8px; font-weight:700;";
  gameTitle.textContent = t("settingsModal.speed");
  gameSection.appendChild(gameTitle);

  // 배속 4종 (시작 화면/주간 화면 모두 설정 가능하며 settings.js 에 영속화)
  const speedWrap = document.createElement("div");
  speedWrap.style.cssText = "display:grid; grid-template-columns:repeat(4,1fr); gap:4px;";
  for (const sp of SPEEDS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = sp.label;
    b.style.cssText = "padding:10px 0; font-size:12px; font-weight:700; min-width:0;";
    if ((getSetting("tickSpeed") ?? state.tickSpeed) === sp.ms) b.classList.add("primary");
    b.addEventListener("click", () => {
      state.tickSpeed = sp.ms;
      setSetting("tickSpeed", sp.ms);
      if (gameActive) saveGame();
      for (const x of speedWrap.children) x.classList.remove("primary");
      b.classList.add("primary");
      const speedBtn = document.getElementById("speed-toggle");
      if (speedBtn) speedBtn.textContent = sp.label;
      for (const pill of document.querySelectorAll("[data-speed-ms]")) {
        const active = Number(pill.dataset.speedMs) === sp.ms;
        pill.classList.toggle("active", active);
        pill.setAttribute("aria-pressed", String(active));
      }
    });
    speedWrap.appendChild(b);
  }
  gameSection.appendChild(speedWrap);

  dialog.appendChild(gameSection);

  // 2) 결승 모달 자동 띄우기 토글
  const finalsSection = document.createElement("section");
  finalsSection.style.marginBottom = "16px";
  const finalsRow = document.createElement("div");
  finalsRow.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px;";
  const finalsLabel = document.createElement("div");
  finalsLabel.style.cssText = "flex:1; min-width:0;";
  const finalsLabelTitle = document.createElement("div");
  finalsLabelTitle.style.cssText = "font-weight:700; font-size:13px;";
  finalsLabelTitle.textContent = t("settingsModal.finalsModalTitle");
  finalsLabel.appendChild(finalsLabelTitle);
  const finalsLabelDesc = document.createElement("div");
  finalsLabelDesc.className = "muted small";
  finalsLabelDesc.style.cssText = "font-size:11px; line-height:1.4;";
  finalsLabelDesc.textContent = t("settingsModal.finalsModalDesc");
  finalsLabel.appendChild(finalsLabelDesc);
  finalsRow.appendChild(finalsLabel);

  const finalsBtn = document.createElement("button");
  finalsBtn.type = "button";
  const isSkip = !!getSetting("skipFinalsModal");
  finalsBtn.textContent = isSkip ? t("settingsModal.toggleOff") : t("settingsModal.toggleOn");
  finalsBtn.className = isSkip ? "" : "primary";
  const finalsTextWrap = finalsRow.firstElementChild;
  if (finalsTextWrap) {
    const isKoModal = getLocale() === "ko";
    const fTitleEl = finalsTextWrap.children[0];
    const fDescEl = finalsTextWrap.children[1];
    if (fTitleEl) {
      fTitleEl.textContent = isKoModal ? "결승·포스트시즌 라이브 중계 표시" : "Show Finals & Postseason Live Broadcast";
    }
    if (fDescEl) {
      fDescEl.textContent = isKoModal
        ? "ON: 결승·포스트시즌·국제대회 라이브 중계 표시 / OFF: 라이브 중계만 자동 스킵 (클러치·딜레마·멘토는 정상 발동)"
        : "ON: Show live broadcast modal / OFF: Auto-skip live broadcast only (regular clutch, dilemma & mentor remain active)";
    }
  }
  const syncFinalsBtn = () => {
    const showLive = !getSetting("skipFinalsModal");
    finalsBtn.textContent = showLive ? t("settingsModal.toggleOn") : t("settingsModal.toggleOff");
    finalsBtn.className = showLive ? "primary" : "";
  };
  finalsBtn.style.cssText = "padding:8px 14px; font-size:12px; font-weight:700; flex-shrink:0;";
  syncFinalsBtn();
  finalsBtn.addEventListener("click", () => {
    const nextSkip = !getSetting("skipFinalsModal");
    setSetting("skipFinalsModal", nextSkip);
    syncFinalsBtn();
  });
  finalsRow.appendChild(finalsBtn);
  finalsSection.appendChild(finalsRow);
  dialog.appendChild(finalsSection);

  // 2.2) 장비 내구도 소진 시 자동 재구매 토글
  const rebuySection = document.createElement("section");
  rebuySection.style.marginBottom = "16px";
  const rebuyRow = document.createElement("div");
  rebuyRow.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px;";
  const rebuyLabel = document.createElement("div");
  rebuyLabel.style.cssText = "flex:1; min-width:0;";
  const rebuyTitle = document.createElement("div");
  rebuyTitle.style.cssText = "font-weight:700; font-size:13px;";
  rebuyTitle.textContent = getLocale() === "ko" ? "장비 자동 재구매" : "Auto-Repurchase Gear";
  rebuyLabel.appendChild(rebuyTitle);
  const rebuyDesc = document.createElement("div");
  rebuyDesc.className = "muted small";
  rebuyDesc.style.cssText = "font-size:11px; line-height:1.4;";
  rebuyDesc.textContent = getLocale() === "ko"
    ? "ON: 내구도 0 시 자금이 있으면 자동 재구매 / OFF: 일시정지 후 구매 알림"
    : "ON: Auto-rebuy when worn out / OFF: Pause and ask to rebuy";
  rebuyLabel.appendChild(rebuyDesc);
  rebuyRow.appendChild(rebuyLabel);
  const rebuyBtn = document.createElement("button");
  rebuyBtn.type = "button";
  const syncRebuyBtn = () => {
    const on = !!getSetting("autoRebuyGear");
    rebuyBtn.textContent = on ? t("settingsModal.toggleOn") : t("settingsModal.toggleOff");
    rebuyBtn.className = on ? "primary" : "";
  };
  rebuyBtn.style.cssText = "padding:8px 14px; font-size:12px; font-weight:700; flex-shrink:0;";
  syncRebuyBtn();
  rebuyBtn.addEventListener("click", () => {
    setSetting("autoRebuyGear", !getSetting("autoRebuyGear"));
    syncRebuyBtn();
  });
  rebuyRow.appendChild(rebuyBtn);
  rebuySection.appendChild(rebuyRow);
  dialog.appendChild(rebuySection);

  // 2.5) 사운드 — 음소거 토글 + 효과음/BGM 볼륨
  const audioSection = document.createElement("section");
  audioSection.style.marginBottom = "16px";

  const audioRow = document.createElement("div");
  audioRow.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;";
  const audioLabel = document.createElement("div");
  audioLabel.style.cssText = "font-weight:700; font-size:13px;";
  audioLabel.textContent = t("settingsModal.soundTitle");
  audioRow.appendChild(audioLabel);

  const muteBtn = document.createElement("button");
  muteBtn.type = "button";
  const syncMute = () => {
    const m = !!getSetting("muted");
    muteBtn.textContent = m ? t("settingsModal.soundMuted") : t("settingsModal.soundOn");
    muteBtn.className = m ? "" : "primary";
  };
  muteBtn.style.cssText = "padding:8px 14px; font-size:12px; font-weight:700; flex-shrink:0;";
  syncMute();
  muteBtn.addEventListener("click", () => {
    setSetting("muted", !getSetting("muted"));
    syncMute();
    applyAudioSettings();
    if (!getSetting("muted")) sfx("click");
  });
  audioRow.appendChild(muteBtn);
  audioSection.appendChild(audioRow);

  // 볼륨 슬라이더 (BGM / 효과음)
  const mkVol = (key, labelKey, onChange) => {
    const wrap = document.createElement("div");
    wrap.style.cssText = "display:flex; align-items:center; gap:8px; margin-top:6px;";
    const lab = document.createElement("span");
    lab.className = "muted small";
    lab.style.cssText = "font-size:11px; width:64px; flex-shrink:0;";
    lab.textContent = t(labelKey);
    const rng = document.createElement("input");
    rng.type = "range"; rng.min = "0"; rng.max = "100"; rng.step = "5";
    rng.value = String(Math.round((getSetting(key) ?? 0.5) * 100));
    rng.style.cssText = "flex:1; min-width:0;";
    rng.addEventListener("input", () => {
      setSetting(key, Number(rng.value) / 100);
      onChange?.();
    });
    wrap.appendChild(lab);
    wrap.appendChild(rng);
    return wrap;
  };
  audioSection.appendChild(mkVol("bgmVolume", "settingsModal.soundBgm", () => applyAudioSettings()));
  audioSection.appendChild(mkVol("sfxVolume", "settingsModal.soundSfx", () => sfx("click")));

  dialog.appendChild(audioSection);

  // 2) 언어 토글
  const langSection = document.createElement("section");
  const langTitle = document.createElement("div");
  langTitle.className = "muted small";
  langTitle.style.cssText = "font-size:11px; margin-bottom:8px; font-weight:700;";
  langTitle.textContent = t("settingsModal.language");
  langSection.appendChild(langTitle);

  const langBtn = document.createElement("button");
  langBtn.type = "button";
  langBtn.textContent = localeToggleLabel();
  langBtn.style.cssText = "width:100%; padding:12px; font-size:14px;";
  langBtn.addEventListener("click", () => {
    toggleLocale();
    syncStateLocaleNames(state, getLocale());
    // 현재 뷰 재렌더 + chrome 갱신. 모달은 닫음.
    closeSettingsModal();
    route(state.view ?? "menu");
  });
  langSection.appendChild(langBtn);

  dialog.appendChild(langSection);

  // 3) 튜토리얼 다시 보기
  const tutSection = document.createElement("section");
  tutSection.style.marginTop = "14px";
  const tutTitle = document.createElement("div");
  tutTitle.className = "muted small";
  tutTitle.style.cssText = "font-size:11px; margin-bottom:8px; font-weight:700;";
  tutTitle.textContent = t("v2.tutorialSection");
  tutSection.appendChild(tutTitle);

  const tutBtn = document.createElement("button");
  tutBtn.type = "button";
  tutBtn.id = "reset-tutorial-btn";
  tutBtn.textContent = t("v2.replayTutorial");
  tutBtn.style.cssText = "width:100%; padding:10px; font-size:13px;";
  tutBtn.addEventListener("click", () => {
    closeSettingsModal();
    window.NinthTutorial?.reset?.();
  });
  tutSection.appendChild(tutBtn);

  const guideBtn = document.createElement("button");
  guideBtn.type = "button";
  guideBtn.id = "open-guide-page-btn";
  guideBtn.textContent = getLocale() === "ko" ? "📖 초보자 · 해외진출 공략 가이드" : "📖 Strategy & Career Guide";
  guideBtn.style.cssText = "width:100%; padding:10px; font-size:13px; margin-top:6px;";
  guideBtn.addEventListener("click", () => {
    window.open("./guide.html", "_blank", "noopener");
  });
  tutSection.appendChild(guideBtn);

  dialog.appendChild(tutSection);

  // 4) 데이터 전체 초기화 (타이틀 전면 버튼에서 설정 모달 내부로 일원화)
  const resetSection = document.createElement("section");
  resetSection.style.marginTop = "14px";
  resetSection.style.paddingTop = "12px";
  resetSection.style.borderTop = "1px dashed var(--border)";

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.id = "settings-reset-all-btn";
  resetBtn.className = "danger";
  resetBtn.textContent = t("menu.resetAll");
  resetBtn.style.cssText = "width:100%; padding:10px; font-size:12.5px; font-weight:700;";
  resetBtn.addEventListener("click", () => {
    const cloudIncluded = isSignedIn();
    showConfirmModal({
      title: t("menu.resetAll"),
      message: cloudIncluded ? t("menu.confirmResetAllCloud") : t("menu.confirmResetAll"),
      confirmLabel: t("menu.resetAll"),
      cancelLabel: t("common.cancel"),
      danger: true,
      onConfirm: async () => {
        if (cloudIncluded) {
          const r = await deleteFromCloud();
          if (!r.ok && r.reason !== "not_found") {
            console.warn("[reset] cloud delete failed:", r.reason);
          }
        }
        resetAllData();
        location.reload();
      },
    });
  });
  resetSection.appendChild(resetBtn);
  dialog.appendChild(resetSection);

  backdrop.appendChild(dialog);

  // 외부 클릭 → 닫기
  backdrop.addEventListener("click", e => {
    if (e.target === backdrop) closeSettingsModal();
  });

  document.body.appendChild(backdrop);
}

export function closeSettingsModal() {
  if (backdrop) {
    backdrop.remove();
    backdrop = null;
  }
}
