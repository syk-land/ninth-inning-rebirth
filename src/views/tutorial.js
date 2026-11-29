// 9th Inning Rebirth v2.0 - Spotlight 3-Step Tutorial (EN/KO auto-sync, prefers-reduced-motion safe)
(function () {
  const STORAGE_KEY = "ninth_inning_tutorial_seen_v2";

  function isKo() {
    try {
      const saved = localStorage.getItem("ninthinning.locale.v1") || localStorage.getItem("locale") || "";
      if (saved === "ko") return true;
      if (saved === "en") return false;
      const lang = document.documentElement.getAttribute("lang");
      if (lang === "ko") return true;
      if (lang === "en") return false;
    } catch {}
    return false;
  }

  function getSteps() {
    if (isKo()) {
      return [
        {
          title: "1. 드림 구단 & 진화하는 6등급 카드",
          img: "assets/img/event-draft.webp",
          body: "KBO 10개 오마주 드림 구단과 등번호, 아키타입을 고르세요. OVR 상승과 MVP 수상에 따라 노말에서 시그니처 카드까지 진화합니다.",
          hint: "전생의 등번호를 계승하면 구단 신뢰와 명성 보너스를 얻습니다.",
          cta: "다음",
          skip: "건너뛰기",
          prev: "이전",
        },
        {
          title: "2. 3단 스타디움 · ABS · 구단 상점",
          img: "assets/img/field-stadium.webp",
          body: "실시간 16-bit 구장과 ABS 스트라이크 탄착군, 팬 커뮤니티 피드를 확인하며 훈련과 휴식을 배분하세요. 상점(40종) 장비와 상무 조기입대 전략도 활용하세요.",
          hint: "병역 복무 시즌은 FA 등록 일수에 산입되지 않습니다.",
          cta: "다음",
          skip: "건너뛰기",
          prev: "이전",
        },
        {
          title: "3. 9회말 클러치 · 숙적 설욕 · 영구결번",
          img: "assets/img/event-hof.webp",
          body: "접전 9회말 4택 클러치 승부를 직접 지휘하고, 이전 회차에 내 연속 기록을 끊은 숙적에게 설욕하세요. 은퇴 시 구단 영구결번 동판과 1200x630 기념 카드를 남길 수 있습니다!",
          hint: "전설의 등번호를 다음 회차로 이어가세요.",
          cta: "플레이볼!",
          skip: "건너뛰기",
          prev: "이전",
        },
      ];
    }
    return [
      {
        title: "1. Dream Club & 6-Tier Evolvable Card",
        img: "assets/img/event-draft.webp",
        body: "Pick your dream KBO homage club, jersey number, and player archetype. Evolve your card from Normal all the way to Hologram Signature!",
        hint: "Reusing a retired legend number unlocks special club trust bonuses.",
        cta: "Next",
        skip: "Skip",
        prev: "Prev",
      },
      {
        title: "2. Live Stadium, ABS Zone & Career Shop",
        img: "assets/img/field-stadium.webp",
        body: "Track live pitch locations on the KBO ABS Zone HUD, read clubhouse media buzz, upgrade gear across 40 shop items, or apply for Sangmu duty.",
        hint: "Balance stamina and pitch clock pressure every week.",
        cta: "Next",
        skip: "Skip",
        prev: "Prev",
      },
      {
        title: "3. 9th-Inning Clutch, Rivals & Retired Plaques",
        img: "assets/img/event-hof.webp",
        body: "Call critical 4-option clutch plays, settle cross-run grudges against 150 named rivals, and immortalize your jersey in club history with a 1200x630 share card!",
        hint: "Step into the box and rewrite your legacy.",
        cta: "Play Ball!",
        skip: "Skip",
        prev: "Prev",
      },
    ];
  }

  function injectStyles() {
    if (document.getElementById("kairo-tut-style")) return;
    const st = document.createElement("style");
    st.id = "kairo-tut-style";
    st.textContent = `
      .kairo-tut-backdrop{position:fixed;inset:0;z-index:9999;background:rgba(4,9,18,.78);display:flex;align-items:center;justify-content:center;padding:16px}
      .kairo-tut-card{width:100%;max-width:380px;background:#fff9ea;border:3px solid #4a3321;border-radius:10px;padding:14px;color:#2f1f14;box-shadow:0 5px 0 #4a3321,0 12px 28px rgba(0,0,0,.45)}
      .kairo-tut-img{width:100%;height:132px;object-fit:cover;border-radius:6px;border:2px solid #4a3321;margin-bottom:10px;image-rendering:pixelated}
      .kairo-tut-title{font-size:15px;font-weight:900;color:#1d522b;margin:0 0 6px;border-bottom:2px dashed #d6c39c;padding-bottom:5px}
      .kairo-tut-body{font-size:13px;line-height:1.5;color:#2f1f14;margin:0 0 8px}
      .kairo-tut-hint{font-size:11px;font-style:italic;color:#6e553f;margin:0 0 12px}
      .kairo-tut-footer{display:flex;align-items:center;justify-content:space-between;gap:8px}
      .kairo-tut-dots{display:flex;gap:5px}
      .kairo-tut-dot{width:8px;height:8px;border-radius:2px;background:#d6c39c;border:1px solid #4a3321}
      .kairo-tut-dot.active{background:#ff9f1c}
      .kairo-tut-btns{display:flex;gap:6px}
      .kairo-tut-btn{padding:6px 11px;border-radius:6px;border:2px solid #4a3321;background:#fff4d6;color:#2f1f14;font-size:12px;font-weight:800;cursor:pointer;box-shadow:0 2px 0 #4a3321}
      .kairo-tut-btn.primary{background:#ff9f1c;color:#ffffff;text-shadow:1px 1px 0 #7a3e00}
      @keyframes kTutFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
    `;
    document.head.appendChild(st);
  }

  function openTutorial(startIdx) {
    injectStyles();
    const existing = document.getElementById("kairo-tut-backdrop");
    if (existing) existing.remove();
    const STEPS = getSteps();
    let idx = startIdx || 0;

    const bd = document.createElement("div");
    bd.id = "kairo-tut-backdrop";
    bd.className = "kairo-tut-backdrop";
    bd.setAttribute("role", "dialog");
    bd.setAttribute("aria-modal", "true");
    document.body.appendChild(bd);

    function render() {
      const step = STEPS[idx];
      bd.innerHTML = `
        <div class="kairo-tut-card">
          <img class="kairo-tut-img" src="${step.img}" alt="" />
          <h3 class="kairo-tut-title">${step.title}</h3>
          <p class="kairo-tut-body">${step.body}</p>
          <p class="kairo-tut-hint">${step.hint}</p>
          <div class="kairo-tut-footer">
            <div class="kairo-tut-dots">${STEPS.map((_, i) => `<span class="kairo-tut-dot ${i === idx ? "active" : ""}"></span>`).join("")}</div>
            <div class="kairo-tut-btns">
              <button type="button" class="kairo-tut-btn" data-act="skip">${step.skip}</button>
              ${idx > 0 ? `<button type="button" class="kairo-tut-btn" data-act="prev">${step.prev}</button>` : ""}
              <button type="button" class="kairo-tut-btn primary" data-act="next">${step.cta}</button>
            </div>
          </div>
        </div>
      `;
      bd.querySelector("[data-act='skip']").onclick = close;
      const prevBtn = bd.querySelector("[data-act='prev']");
      if (prevBtn) prevBtn.onclick = () => { idx--; render(); };
      bd.querySelector("[data-act='next']").onclick = () => {
        if (idx < STEPS.length - 1) { idx++; render(); } else { close(); }
      };
    }

    function close() {
      bd.remove();
      try { localStorage.setItem(STORAGE_KEY, "1"); } catch {}
    }

    render();
  }

  function init() {
    injectStyles();
    const topHelpBtn = document.getElementById("tutorial-help-btn");
    if (topHelpBtn) {
      topHelpBtn.addEventListener("click", () => openTutorial(0));
    }
    try {
      if (!localStorage.getItem(STORAGE_KEY)) {
        setTimeout(() => openTutorial(0), 400);
      }
    } catch {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
