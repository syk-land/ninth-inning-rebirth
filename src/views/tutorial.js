// 9th Inning Rebirth v3 - Kairosoft 5-Step Interactive Spotlight Tour
(function () {
  const LEGACY_SEEN_KEY = "ninth_inning_tutorial_seen_v2";
  const STATE_KEY = "ninth_inning_tutorial_v3";
  const CLICK_COOLDOWN_MS = 320;

  let activeMode = "auto"; // "auto" | "manual"
  let currentIdx = 0;
  let rootEl = null;
  let lastTriggerTs = 0;
  let prevFocused = null;
  let activeCleanup = null;

  function isKo() {
    try {
      const saved = localStorage.getItem("ninthinning.locale.v1") || localStorage.getItem("locale") || "";
      if (saved === "ko") return true;
      if (saved === "en") return false;
      const lang = document.documentElement.getAttribute("lang");
      if (lang === "ko") return true;
      if (lang === "en") return false;
      if (typeof navigator !== "undefined" && String(navigator.language || "").toLowerCase().startsWith("ko")) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function loadTutState() {
    try {
      if (localStorage.getItem(LEGACY_SEEN_KEY) === "1") {
        return { completed: true, stepIdx: 0 };
      }
      const raw = localStorage.getItem(STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          completed: !!parsed.completed,
          stepIdx: Number.isFinite(parsed.stepIdx) ? parsed.stepIdx : 0,
        };
      }
    } catch (_) {}
    return { completed: false, stepIdx: 0 };
  }

  function saveTutState(patch) {
    try {
      const prev = loadTutState();
      const next = { ...prev, ...patch };
      localStorage.setItem(STATE_KEY, JSON.stringify(next));
      if (next.completed) {
        localStorage.setItem(LEGACY_SEEN_KEY, "1");
      } else {
        localStorage.removeItem(LEGACY_SEEN_KEY);
      }
    } catch (_) {}
  }

  function hasActiveSave() {
    try {
      return !!localStorage.getItem("ninthinning.save.v1");
    } catch (_) {
      return false;
    }
  }

  function notifyTutorialState() {
    try {
      window.dispatchEvent(new CustomEvent("nir:tutorial-state", { detail: { active: !!window.__tutorialActive } }));
    } catch (_) {}
  }

  function getSteps() {
    const ko = isKo();
    const saved = hasActiveSave();
    return [
      {
        id: "menu_start",
        view: "start",
        target: saved
          ? "[data-tutorial-target='start-quick'], #custom-create-btn, [data-tutorial-target='start-create']"
          : "#custom-create-btn, [data-tutorial-target='start-create'], [data-tutorial-target='start-quick']",
        allowPageInteraction: true,
        delegateOnAuto: true,
        title: saved
          ? (ko ? "1/5. 이어하기 & 새 커리어 시작" : "1/5. Continue or New Prospect")
          : (ko ? "1/5. 나만의 야구 유망주 입단" : "1/5. Create Your Baseball Prospect"),
        body: saved
          ? (ko
            ? "저장된 커리어를 바로 [이어하기] 하거나 [새 게임]으로 새로운 유망주를 만들 수 있습니다."
            : "Tap [Continue] to resume your saved career, or choose [New Game] to start fresh.")
          : (ko
            ? "출신 지역과 등번호를 고르는 [선수 커스텀 생성] 또는 1클릭 [▶ 바로 시작 (1클릭)] 버튼을 눌러 첫 커리어를 시작하세요."
            : "Choose [Custom Player] to pick your hometown and jersey number, or tap [▶ Play Now (Quick Start)] to jump right in."),
        hint: ko ? "매니저: 전국 대회 제패를 향해 첫걸음을 내디뎌 봅시다!" : "Manager: Let's kick off our road to the championship!",
        cta: ko ? "다음" : "Next",
      },
      {
        id: "create_club",
        view: "menu",
        target: "[data-region], .create-form-col",
        preferPlacement: "bottom",
        avoidSelector: ".nir-player-card, .create-preview-col",
        allowPageInteraction: true,
        title: ko ? "2/5. 출신 지역 & 포지션 선택" : "2/5. Hometown & Player Card",
        body: ko
          ? "이름·출신 지역과 아키타입·등번호를 자유롭게 고른 뒤 [게임 시작]을 누르세요. 우측 6등급 카드 프리뷰가 실시간으로 변합니다."
          : "Pick your name, hometown, archetype, and jersey #, then press Start Game—watch your live card preview update on the right.",
        hint: ko ? "같은 등번호로 2회차 환생 시 영구결번 계승 보너스를 얻습니다." : "Reusing a legend's number unlocks club trust succession bonuses.",
        cta: ko ? "직접 설정하기" : "Customize",
      },
      {
        id: "weekly_dock",
        view: "weekly",
        target: "[data-tutorial-target='training-dock']",
        title: ko ? "3/5. 1클릭 훈련 & 명령 독" : "3/5. 1-Click Training & Info Dock",
        body: ko
          ? "우측 픽셀 아이콘 탭(훈련·능력치·기록·경기·순위)으로 즉시 전환하고, 원하는 훈련 방침 카드를 클릭해 주간 일정을 채우세요."
          : "Switch panels in 1 click via the pixel icon tabs (Train, Stats, Record, Games, Rank) and pick your weekly training focus.",
        hint: ko ? "매니저: 화살표 없이 아이콘 한 번으로 모든 정보를 확인합니다." : "Manager: Instant 1-click access—no hidden menus.",
        cta: ko ? "다음" : "Next",
      },
      {
        id: "play_speed",
        view: "weekly",
        target: "[data-tutorial-target='play-speed-controls']",
        delegateOnAuto: true,
        title: ko ? "4/5. ▶ 진행 & 1x·2x·4x 배속 조작" : "4/5. Play & Speed Controls",
        body: ko
          ? "커스텀 생성 직후에는 안전을 위해 일시정지되어 있습니다. 상단 전광판의 [▶ 진행] 버튼이나 1x·2x·4x 배속을 눌러 시즌을 굴리세요!"
          : "Seasons start paused after custom creation. Press [▶ Play] and pick 1x, 2x, or 4x speed on the top scoreboard to run weeks!",
        hint: ko ? "단축키 Space(진행/정지), 1~4(배속)도 지원합니다." : "Shortcuts: Space toggles Play/Pause; 1-4 switches speed.",
        cta: ko ? "다음" : "Next",
      },
      {
        id: "stadium_shop",
        view: "weekly",
        target: "[data-tutorial-target='stadium-and-shop'], #open-career-shop-btn, #open-career-shop-quick-btn",
        title: ko ? "5/5. 라이브 구장 & 구단 상점(40종)" : "5/5. Live Stadium & Career Shop",
        body: ko
          ? "중앙 라이브 구장과 ABS 탄착군·팬 뉴스로 경기 흐름을 보고, 자금이 모이면 [구단 상점]에서 장비·코치 스태프를 영입해 OVR을 끌어올리세요!"
          : "Watch live 16-bit action, ABS pitch calls, and media buzz in the center, then visit [Career Shop] to buy gear and staff!",
        hint: ko ? "언제든 상단 [?] 버튼이나 설정에서 가이드를 다시 볼 수 있습니다." : "Reopen this guide anytime from the [?] button or Settings.",
        cta: ko ? "플레이볼!" : "Play Ball!",
      },
    ];
  }

  function injectStyles() {
    if (document.getElementById("kairo-tut-style")) return;
    const st = document.createElement("style");
    st.id = "kairo-tut-style";
    st.textContent = `
      .kairo-tut-root{position:fixed;inset:0;z-index:9990;pointer-events:none}
      .kairo-tut-seg{position:fixed;background:rgba(6,14,9,0.62);pointer-events:auto;transition:all 160ms ease-out}
      .kairo-tut-ring{position:fixed;border-radius:10px;border:3px solid #ffe259;box-shadow:0 0 0 2px #1d522b,0 0 22px rgba(56,163,255,0.85);pointer-events:none;z-index:9992;animation:kTutPulse 1.2s ease-in-out infinite}
      .kairo-tut-arrow{position:fixed;z-index:9994;font-size:18px;font-weight:900;color:#ffe259;text-shadow:0 2px 0 #1d522b,0 0 8px rgba(0,0,0,0.6);pointer-events:none;animation:kTutBounce 0.85s ease-in-out infinite}
      .kairo-tut-skipall{position:fixed;top:max(10px,env(safe-area-inset-top,0px));left:max(10px,env(safe-area-inset-left,0px));z-index:9995;pointer-events:auto;padding:5px 10px;border-radius:6px;border:2px solid #4a3321;background:#fff9ea;color:#4a3321;font-size:11px;font-weight:800;cursor:pointer;box-shadow:0 2px 0 #4a3321}
      .kairo-tut-card{position:fixed;z-index:9994;pointer-events:auto;width:min(360px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow-y:auto;background:#fff9ea;border:3px solid #4a3321;border-radius:10px;padding:12px;color:#2f1f14;box-shadow:0 5px 0 #4a3321,0 14px 32px rgba(0,0,0,0.48)}
      .kairo-tut-head{display:flex;align-items:center;gap:8px;margin-bottom:6px;border-bottom:2px dashed #d6c39c;padding-bottom:6px}
      .kairo-tut-avatar{width:28px;height:28px;border-radius:6px;border:2px solid #4a3321;background:#f4e6c6;image-rendering:pixelated;flex-shrink:0}
      .kairo-tut-title{font-size:14px;font-weight:900;color:#1d522b;margin:0;line-height:1.25}
      .kairo-tut-body{font-size:12.5px;line-height:1.48;color:#2f1f14;margin:0 0 6px}
      .kairo-tut-hint{font-size:11px;font-style:italic;color:#6e553f;margin:0 0 10px;line-height:1.35}
      .kairo-tut-footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
      .kairo-tut-dots{display:flex;gap:5px}
      .kairo-tut-dot{width:8px;height:8px;border-radius:2px;background:#d6c39c;border:1px solid #4a3321}
      .kairo-tut-dot.active{background:#ff9f1c}
      .kairo-tut-btns{display:flex;gap:6px;margin-left:auto}
      .kairo-tut-btn{padding:6px 10px;border-radius:6px;border:2px solid #4a3321;background:#fff4d6;color:#2f1f14;font-size:12px;font-weight:800;cursor:pointer;box-shadow:0 2px 0 #4a3321}
      .kairo-tut-btn.primary{background:#ff9f1c;color:#ffffff;text-shadow:1px 1px 0 #7a3e00}
      @keyframes kTutPulse{0%,100%{transform:scale(1);opacity:.95}50%{transform:scale(1.015);opacity:1}}
      @keyframes kTutBounce{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
      @media (prefers-reduced-motion:reduce){.kairo-tut-ring,.kairo-tut-arrow{animation:none}}
    `;
    document.head.appendChild(st);
  }

  function findVisibleTarget(selector) {
    if (!selector) return null;
    for (const part of String(selector).split(",")) {
      const s = part.trim();
      if (!s) continue;
      const candidates = document.querySelectorAll(s);
      for (const el of candidates) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden") {
          return el;
        }
      }
    }
    return null;
  }

  function cleanupTargetListener() {
    if (typeof activeCleanup === "function") {
      try { activeCleanup(); } catch (_) {}
      activeCleanup = null;
    }
  }

  function closeTutorial(markComplete = true) {
    cleanupTargetListener();
    if (rootEl) {
      rootEl.remove();
      rootEl = null;
    }
    window.__tutorialActive = false;
    notifyTutorialState();
    if (markComplete) {
      saveTutState({ completed: true, stepIdx: 0 });
    }
    if (prevFocused && typeof prevFocused.focus === "function") {
      try { prevFocused.focus({ preventScroll: true }); } catch (_) {}
      prevFocused = null;
    }
  }

  function positionCard(cardEl, rect, arrowEl, step = null) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cw = cardEl.offsetWidth || Math.min(360, vw - 24);
    const ch = cardEl.offsetHeight || 200;
    const pad = 12;

    if (!rect) {
      cardEl.style.left = `${Math.max(pad, Math.round((vw - cw) / 2))}px`;
      cardEl.style.top = `${Math.max(pad, Math.round((vh - ch) / 2))}px`;
      arrowEl.hidden = true;
      return;
    }

    const avoidEl = step?.avoidSelector ? findVisibleTarget(step.avoidSelector) : null;
    const avoidRect = avoidEl ? avoidEl.getBoundingClientRect() : null;
    const overlapsAvoid = (cand) => {
      if (!avoidRect) return false;
      const rRight = cand.left + cw;
      const rBottom = cand.top + ch;
      return !(rRight <= avoidRect.left + 4 || cand.left >= avoidRect.right - 4 || rBottom <= avoidRect.top + 4 || cand.top >= avoidRect.bottom - 4);
    };

    const sideCandidates = [];
    if (rect.right + 14 + cw <= vw - pad) {
      sideCandidates.push({
        left: rect.right + 14,
        top: Math.max(pad, Math.min(vh - ch - pad, rect.top + (rect.height - ch) / 2)),
        arrow: "◀",
        ax: rect.right + 2,
        ay: Math.max(pad, Math.min(vh - 24, rect.top + rect.height / 2 - 10)),
      });
    }
    if (rect.left - 14 - cw >= pad) {
      sideCandidates.push({
        left: rect.left - 14 - cw,
        top: Math.max(pad, Math.min(vh - ch - pad, rect.top + (rect.height - ch) / 2)),
        arrow: "▶",
        ax: rect.left - 20,
        ay: Math.max(pad, Math.min(vh - 24, rect.top + rect.height / 2 - 10)),
      });
    }

    const vertCandidates = [];
    if (rect.bottom + 14 + ch <= vh - pad) {
      const alignedLeft = step?.preferPlacement === "bottom"
        ? Math.max(pad, Math.min(vw - cw - pad, rect.left))
        : Math.max(pad, Math.min(vw - cw - pad, rect.left + (rect.width - cw) / 2));
      vertCandidates.push({
        left: alignedLeft,
        top: rect.bottom + 14,
        arrow: "▲",
        ax: Math.max(pad, Math.min(vw - 24, alignedLeft + Math.min(cw / 2, rect.width / 2) - 8)),
        ay: rect.bottom + 2,
      });
    }
    if (rect.top - 14 - ch >= pad) {
      vertCandidates.push({
        left: Math.max(pad, Math.min(vw - cw - pad, rect.left + (rect.width - cw) / 2)),
        top: rect.top - 14 - ch,
        arrow: "▼",
        ax: Math.max(pad, Math.min(vw - 24, rect.left + rect.width / 2 - 8)),
        ay: rect.top - 22,
      });
    }

    const ordered = step?.preferPlacement === "bottom"
      ? [...vertCandidates, ...sideCandidates]
      : [...sideCandidates, ...vertCandidates];
    const safeOrdered = ordered.filter((c) => !overlapsAvoid(c));
    const fallbackLeft = avoidRect && avoidRect.left > vw * 0.45
      ? pad
      : Math.max(pad, Math.round((vw - cw) / 2));
    const chosen = safeOrdered[0] || ordered[0] || {
      left: fallbackLeft,
      top: Math.max(pad, vh - ch - pad),
      arrow: "▲",
      ax: Math.max(pad, Math.min(vw - 24, rect.left + rect.width / 2 - 8)),
      ay: Math.min(vh - 24, rect.bottom + 2),
    };

    cardEl.style.left = `${Math.round(chosen.left)}px`;
    cardEl.style.top = `${Math.round(chosen.top)}px`;
    arrowEl.hidden = false;
    arrowEl.textContent = chosen.arrow;
    arrowEl.style.left = `${Math.round(chosen.ax)}px`;
    arrowEl.style.top = `${Math.round(chosen.ay)}px`;
  }

  function renderStep() {
    if (!rootEl) return;
    cleanupTargetListener();
    const STEPS = getSteps();
    if (currentIdx < 0) currentIdx = 0;
    if (currentIdx >= STEPS.length) {
      closeTutorial(true);
      return;
    }

    const step = STEPS[currentIdx];
    const ko = isKo();
    let targetEl = findVisibleTarget(step.target);
    if (!targetEl && step.view === "weekly") {
      if (step.id === "weekly_dock") {
        const rightTabBtn = document.getElementById("tab-btn-right");
        if (rightTabBtn) rightTabBtn.click();
      } else if (step.id === "stadium_shop") {
        const centerTabBtn = document.getElementById("tab-btn-center");
        if (centerTabBtn) centerTabBtn.click();
      }
      targetEl = findVisibleTarget(step.target);
    }
    if (targetEl && typeof targetEl.scrollIntoView === "function") {
      try { targetEl.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (_) {}
    }

    const pad = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let rect = null;
    if (targetEl) {
      const r = targetEl.getBoundingClientRect();
      rect = {
        left: Math.max(0, r.left - pad),
        top: Math.max(0, r.top - pad),
        right: Math.min(vw, r.right + pad),
        bottom: Math.min(vh, r.bottom + pad),
      };
      rect.width = Math.max(0, rect.right - rect.left);
      rect.height = Math.max(0, rect.bottom - rect.top);
    }

    rootEl.innerHTML = "";

    // 4-segment overlay leaving spotlight rect clickable
    if (rect) {
      const segs = [
        { left: 0, top: 0, width: vw, height: rect.top },
        { left: 0, top: rect.bottom, width: vw, height: Math.max(0, vh - rect.bottom) },
        { left: 0, top: rect.top, width: rect.left, height: rect.height },
        { left: rect.right, top: rect.top, width: Math.max(0, vw - rect.right), height: rect.height },
      ];
      for (const s of segs) {
        if (s.width <= 0 || s.height <= 0) continue;
        const d = document.createElement("div");
        d.className = "kairo-tut-seg";
        d.style.cssText = `left:${s.left}px;top:${s.top}px;width:${s.width}px;height:${s.height}px;${step.allowPageInteraction ? "pointer-events:none;" : ""}`;
        rootEl.appendChild(d);
      }
      const ring = document.createElement("div");
      ring.className = "kairo-tut-ring";
      ring.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;`;
      rootEl.appendChild(ring);
    } else {
      const fullDim = document.createElement("div");
      fullDim.className = "kairo-tut-seg";
      fullDim.style.cssText = activeMode === "manual" ? "inset:0;pointer-events:none;" : "inset:0;";
      rootEl.appendChild(fullDim);
    }

    const skipAllBtn = document.createElement("button");
    skipAllBtn.type = "button";
    skipAllBtn.className = "kairo-tut-skipall";
    skipAllBtn.dataset.act = "skip-all";
    const topbarRect = document.querySelector(".topbar")?.getBoundingClientRect?.();
    const skipTop = Math.max(10, Math.round((topbarRect?.bottom ?? 0) + 6));
    skipAllBtn.style.top = `${skipTop}px`;
    skipAllBtn.textContent = ko ? "튜토리얼 전체 건너뛰기" : "Skip Entire Tour";
    skipAllBtn.addEventListener("click", () => closeTutorial(true));
    rootEl.appendChild(skipAllBtn);

    const arrowEl = document.createElement("div");
    arrowEl.className = "kairo-tut-arrow";
    arrowEl.setAttribute("aria-hidden", "true");
    rootEl.appendChild(arrowEl);

    const card = document.createElement("div");
    card.className = "kairo-tut-card";
    const skipTxt = ko ? "건너뛰기" : "Skip";
    const prevTxt = ko ? "이전" : "Prev";
    card.innerHTML = `
      <div class="kairo-tut-head">
        <img class="kairo-tut-avatar" src="assets/img/icons/shop_coach_whistle.webp" width="28" height="28" alt="" />
        <h3 id="kairo-tut-title" class="kairo-tut-title">${step.title}</h3>
      </div>
      <p class="kairo-tut-body">${step.body}</p>
      <p class="kairo-tut-hint">${step.hint}</p>
      <div class="kairo-tut-footer">
        <div class="kairo-tut-dots">${STEPS.map((_, i) => `<span class="kairo-tut-dot ${i === currentIdx ? "active" : ""}"></span>`).join("")}</div>
        <div class="kairo-tut-btns">
          <button type="button" class="kairo-tut-btn" data-act="skip">${skipTxt}</button>
          ${currentIdx > 0 ? `<button type="button" class="kairo-tut-btn" data-act="prev">${prevTxt}</button>` : ""}
          <button type="button" class="kairo-tut-btn primary" data-act="next">${step.cta}</button>
        </div>
      </div>
    `;
    rootEl.appendChild(card);
    positionCard(card, rect, arrowEl, step);

    const nextBtn = card.querySelector("[data-act='next']");
    card.querySelector("[data-act='skip']").addEventListener("click", () => closeTutorial(true));
    const prevBtn = card.querySelector("[data-act='prev']");
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        currentIdx = Math.max(0, currentIdx - 1);
        saveTutState({ stepIdx: currentIdx });
        renderStep();
      });
    }

    nextBtn.addEventListener("click", () => {
      if (step.id === "create_club") {
        if (activeMode === "auto") {
          currentIdx = 2;
          saveTutState({ completed: false, stepIdx: 2 });
        }
        closeTutorial(false);
        const nameInput = document.querySelector(".create-form-col input[type='text']");
        if (nameInput && typeof nameInput.focus === "function") {
          try { nameInput.focus({ preventScroll: true }); } catch (_) {}
        }
        return;
      }
      if (activeMode === "auto" && step.delegateOnAuto && targetEl) {
        const clickable = step.delegateSelector
          ? document.querySelector(step.delegateSelector)
          : (targetEl.matches("button, a") ? targetEl : targetEl.querySelector("button"));
        if (clickable && typeof clickable.click === "function") {
          cleanupTargetListener();
          clickable.click();
          if (step.id === "play_speed") {
            currentIdx = Math.min(STEPS.length, currentIdx + 1);
            saveTutState({ stepIdx: currentIdx });
            setTimeout(renderStep, 80);
          }
          return;
        }
      }
      if (currentIdx < STEPS.length - 1) {
        currentIdx++;
        saveTutState({ stepIdx: currentIdx });
        renderStep();
      } else {
        closeTutorial(true);
      }
    });

    if (activeMode === "auto" && targetEl) {
      const clickTarget = () => {
        if (step.id === "play_speed") {
          currentIdx = Math.min(STEPS.length, currentIdx + 1);
          saveTutState({ stepIdx: currentIdx });
          setTimeout(renderStep, 120);
        } else if (step.id === "weekly_dock" || step.id === "stadium_shop") {
          setTimeout(() => {
            if (currentIdx < STEPS.length - 1) {
              currentIdx++;
              saveTutState({ stepIdx: currentIdx });
              renderStep();
            } else {
              closeTutorial(true);
            }
          }, 150);
        }
      };
      targetEl.addEventListener("click", clickTarget, true);
      activeCleanup = () => targetEl.removeEventListener("click", clickTarget, true);
    }

    try { nextBtn.focus({ preventScroll: true }); } catch (_) {}
  }

  function openTutorial(startIdxOrOpts = 0) {
    injectStyles();
    const existing = document.getElementById("kairo-tut-backdrop");
    if (existing) existing.remove();

    let opts = {};
    if (typeof startIdxOrOpts === "number") {
      opts = { startIdx: startIdxOrOpts, mode: "manual" };
    } else if (startIdxOrOpts && typeof startIdxOrOpts === "object") {
      opts = startIdxOrOpts;
    }

    activeMode = opts.mode || "manual";
    const viewNow = window.__gameState?.view || "start";
    const STEPS = getSteps();
    if (Number.isFinite(opts.startIdx)) {
      currentIdx = opts.startIdx;
    } else {
      const match = STEPS.findIndex(s => s.view === viewNow);
      currentIdx = match >= 0 ? match : 0;
    }

    prevFocused = document.activeElement;
    rootEl = document.createElement("div");
    rootEl.id = "kairo-tut-backdrop";
    rootEl.className = "kairo-tut-root";
    rootEl.setAttribute("role", "dialog");
    rootEl.setAttribute("aria-modal", "false");
    rootEl.setAttribute("aria-labelledby", "kairo-tut-title");
    document.body.appendChild(rootEl);

    window.__tutorialActive = true;
    window.__closeTutorial = () => closeTutorial(false);
    notifyTutorialState();
    lastTriggerTs = Date.now();
    requestAnimationFrame(renderStep);
  }

  function onRouteChange(e) {
    const view = e?.detail?.view;
    if (!view) return;
    const st = loadTutState();
    if (st.completed && !rootEl) return;

    const STEPS = getSteps();
    if (activeMode === "auto" || rootEl) {
      if (view === "menu") {
        currentIdx = 1;
        if (activeMode === "auto") saveTutState({ stepIdx: 1 });
        if (!rootEl) openTutorial({ startIdx: 1, mode: activeMode });
        else requestAnimationFrame(renderStep);
      } else if (view === "weekly") {
        const nextIdx = currentIdx >= 2 && currentIdx < STEPS.length ? currentIdx : 2;
        currentIdx = nextIdx;
        if (activeMode === "auto") saveTutState({ stepIdx: nextIdx });
        if (!rootEl) openTutorial({ startIdx: nextIdx, mode: activeMode });
        else requestAnimationFrame(renderStep);
      } else if (view === "shop" && rootEl) {
        // Hide tour temporarily while shopping so controls stay unobstructed
        closeTutorial(activeMode === "auto");
      } else if (view === "start" && rootEl && currentIdx > 0) {
        currentIdx = 0;
        requestAnimationFrame(renderStep);
      } else if (rootEl) {
        requestAnimationFrame(renderStep);
      }
    }
  }

  function resetAndRestartTutorial() {
    saveTutState({ completed: false, stepIdx: 0 });
    const viewNow = window.__gameState?.view || "start";
    const idx = viewNow === "weekly" ? 2 : viewNow === "menu" ? 1 : 0;
    openTutorial({ startIdx: idx, mode: "auto" });
  }

  function init() {
    injectStyles();
    const topHelpBtn = document.getElementById("tutorial-help-btn");
    if (topHelpBtn) {
      topHelpBtn.addEventListener("click", () => {
        const viewNow = window.__gameState?.view || "start";
        const idx = viewNow === "weekly" ? 2 : viewNow === "menu" ? 1 : 0;
        openTutorial({ startIdx: idx, mode: "manual" });
      });
    }

    window.addEventListener("nir:route", onRouteChange);
    window.addEventListener("resize", () => { if (rootEl) requestAnimationFrame(renderStep); }, { passive: true });
    window.addEventListener("scroll", () => { if (rootEl) requestAnimationFrame(renderStep); }, true);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && rootEl) {
        e.preventDefault();
        closeTutorial(true);
      }
    });

    window.NinthTutorial = {
      open: openTutorial,
      reset: resetAndRestartTutorial,
      close: closeTutorial,
    };

    const st = loadTutState();
    if (!st.completed) {
      setTimeout(() => {
        const cur = loadTutState();
        if (!cur.completed && !rootEl) {
          openTutorial({ startIdx: cur.stepIdx || 0, mode: "auto" });
        }
      }, 360);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
