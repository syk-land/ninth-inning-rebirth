// D-30 실시간 해외 포스팅·FA 입찰 전광판 & KBO 국내 복귀 FA 모달
// Native <dialog> + showModal() 패턴 적용 (modern-web-guidance 'dialog' 준수).

import { state, saveGame } from "../state.js";
import { getLocale } from "../i18n/index.js";
import { sfx } from "../assets/audio.js";
import {
  formatDualOfferValue,
  createOverseasWindowSession,
  stepOverseasWindowDay,
  resolveOverseasChoice,
  acceptOverseasOffer,
  generateKboReturnOffers,
  acceptKboReturnOffer,
} from "../systems/overseasWindow.js";

function clearWindowTimer(timerRef) {
  if (timerRef.id != null) {
    clearInterval(timerRef.id);
    timerRef.id = null;
  }
}

export function showOverseasAndReturnModal({
  overseasElig = null,
  kboReturnElig = null,
  route,
  onStay,
} = {}) {
  state.paused = true;
  const isKo = getLocale() === "ko";
  const player = state.player;
  const dialog = document.createElement("dialog");
  dialog.className = "nir-modal overseas-d30-modal";
  dialog.dataset.modal = "overseasD30";
  dialog.dataset.noDismiss = "1";
  dialog.setAttribute("aria-labelledby", "overseas-modal-title");
  dialog.addEventListener("cancel", (e) => {
    e.preventDefault();
  });
  dialog.addEventListener("close", () => {
    clearWindowTimer(timerRef);
    playing = false;
  });

  const season = state.season;
  const market = season.overseasMarket ?? { viewMode: "gate", session: null, kboOffers: null };
  let viewMode = market.viewMode;
  let session = market.session;
  let kboOffers = market.kboOffers;
  let playing = false;
  let speedMult = 1;
  const timerRef = { id: null };
  const clauseChoices = new Map(Object.entries(market.clauseChoices ?? {}));

  function saveMarket() {
    season.overseasMarket = {
      viewMode, session, kboOffers, clauseChoices: Object.fromEntries(clauseChoices),
    };
    saveGame();
  }

  function closeModal({ resumeAfter = false } = {}) {
    clearWindowTimer(timerRef);
    playing = false;
    dialog.returnValue = "";
    if (dialog.open) dialog.close();
    dialog.remove();
    if (resumeAfter) saveGame();
  }

  function finishTransition() {
    closeModal({ resumeAfter: true });
    state.paused = true;
    saveGame();
    route("weekly");
  }

  function handleStay() {
    if (overseasElig) player._overseasResolvedThisSeason = true;
    if (kboReturnElig) player._kboReturnResolvedThisSeason = true;
    delete season.overseasMarket;
    closeModal();
    saveGame();
    onStay?.();
  }

  function startPlayback() {
    clearWindowTimer(timerRef);
    if (!session || session.finished || session.pendingChoice) {
      playing = false;
      return;
    }
    playing = true;
    const ms = speedMult === 3 ? 130 : 380;
    timerRef.id = setInterval(() => {
      if (!dialog.isConnected || !session || session.finished || session.pendingChoice) {
        playing = false;
        clearWindowTimer(timerRef);
        render();
        return;
      }
      const stepRes = stepOverseasWindowDay(session, player);
      saveMarket();
      if (stepRes.paused) {
        playing = false;
        clearWindowTimer(timerRef);
        sfx(stepRes.reason === "offer_arrived" || stepRes.reason === "media_d20" || stepRes.reason === "showcase_d11" ? "good" : "click");
      }
      render();
    }, ms);
  }

  function stepOnceAndRender() {
    clearWindowTimer(timerRef);
    playing = false;
    if (!session || session.finished || session.pendingChoice) return;
    stepOverseasWindowDay(session, player);
    saveMarket();
    render();
  }

  function skipToEventOrDeadline() {
    clearWindowTimer(timerRef);
    playing = false;
    if (!session || session.finished || session.pendingChoice) return;
    let guard = 35;
    while (!session.finished && !session.pendingChoice && guard-- > 0) {
      const r = stepOverseasWindowDay(session, player);
      if (r.paused) break;
    }
    saveMarket();
    render();
  }

  // Dirty/active D-30 window accidental Esc guard
  dialog.addEventListener("cancel", (e) => {
    if (viewMode === "d30" && session && !session.finished) {
      e.preventDefault();
      const hint = dialog.querySelector("#overseas-esc-guard-msg");
      if (hint) hint.style.visibility = "visible";
      const safeStayBtn = dialog.querySelector("#overseas-safe-stay-btn");
      if (safeStayBtn) safeStayBtn.focus();
    } else {
      handleStay();
    }
  });

  function renderGate() {
    const title = document.createElement("h1");
    title.id = "overseas-modal-title";
    title.className = "overseas-modal-title";
    title.textContent = isKo ? "오프시즌 국제·FA 이적 시장 개장" : "Overseas & Return Free Agency Window";
    dialog.appendChild(title);

    const intro = document.createElement("p");
    intro.className = "small muted";
    intro.style.cssText = "margin:0 0 10px; line-height:1.5;";
    if (overseasElig?.sourceLeague === "npb") {
      intro.textContent = isKo
        ? `NPB ${overseasElig.seasons}시즌 활약으로 메이저리그(MLB) 포스팅·FA 시장(${overseasElig.clauseTriggered ? "보장 조항 발동" : "구단 승인/자격 충족"}) 진출 창구가 열렸습니다.`
        : `Your ${overseasElig.seasons} NPB seasons unlocked the MLB D-30 Posting/FA bidding window.`;
    } else if (overseasElig?.eligible) {
      intro.textContent = isKo
        ? `KBO ${overseasElig.seasons}시즌 자격(${overseasElig.windowType === "fa" ? "해외 FA" : "포스팅"})으로 일본 NPB·미국 MLB 구단이 30일간 실시간 입찰을 시작합니다.`
        : `After ${overseasElig.seasons} KBO seasons (${overseasElig.windowType.toUpperCase()}), enter the 30-day live NPB/MLB bidding room.`;
    } else {
      intro.textContent = isKo
        ? "해외 무대 커리어를 마치고 KBO 친정 및 국내 구단의 복귀 제안을 검토할 수 있습니다."
        : "You are eligible to explore a KBO Homecoming Free Agency return.";
    }
    dialog.appendChild(intro);

    const btnCol = document.createElement("div");
    btnCol.className = "stack";
    btnCol.style.gap = "8px";

    if (overseasElig?.eligible) {
      const goD30 = document.createElement("button");
      goD30.type = "button";
      goD30.id = "open-d30-window-btn";
      goD30.className = "primary";
      goD30.autofocus = true;
      goD30.style.cssText = "padding:11px; font-weight:800; font-size:13px;";
      goD30.textContent = overseasElig.sourceLeague === "npb"
        ? (isKo ? "🇺🇸 MLB D-30 실시간 입찰 개시" : "🇺🇸 Open MLB D-30 Live Window")
        : (isKo ? "🌏 D-30 해외 포스팅·FA 입찰 개시 (NPB·MLB)" : "🌏 Open D-30 NPB/MLB Bidding Window");
      goD30.addEventListener("click", () => {
        sfx("good");
        session ??= createOverseasWindowSession(player, overseasElig);
        viewMode = "d30";
        saveMarket();
        render();
      });
      btnCol.appendChild(goD30);
    }

    if (kboReturnElig?.eligible) {
      const goKbo = document.createElement("button");
      goKbo.type = "button";
      goKbo.id = "open-kbo-return-btn";
      goKbo.className = overseasElig?.eligible ? "gold" : "primary";
      if (!overseasElig?.eligible) goKbo.autofocus = true;
      goKbo.style.cssText = "padding:11px; font-weight:800; font-size:13px;";
      goKbo.textContent = isKo ? "🇰🇷 KBO 국내 복귀 FA 시장 진입" : "🇰🇷 Enter KBO Return FA Market";
      goKbo.addEventListener("click", () => {
        sfx("click");
        kboOffers ??= generateKboReturnOffers(player);
        viewMode = "kbo_return";
        saveMarket();
        render();
      });
      btnCol.appendChild(goKbo);
    }

    const stayBtn = document.createElement("button");
    stayBtn.type = "button";
    stayBtn.id = "overseas-gate-stay-btn";
    stayBtn.style.cssText = "padding:10px; font-weight:700;";
    stayBtn.textContent = isKo ? "현 소속 구단 잔류 · 일반 오프시즌 진행" : "Stay with Current Club";
    stayBtn.addEventListener("click", handleStay);
    btnCol.appendChild(stayBtn);

    dialog.appendChild(btnCol);
  }

  function renderD30() {
    const title = document.createElement("h1");
    title.id = "overseas-modal-title";
    title.className = "overseas-modal-title";
    title.textContent = isKo ? "D-30 해외 포스팅 · FA 실시간 입찰 전광판" : "D-30 Live International Bidding Board";
    dialog.appendChild(title);

    // 1. LED Scoreboard Banner
    const led = document.createElement("div");
    led.className = "d30-led-banner";
    const pct = Math.round(((30 - session.dayLeft) / 30) * 100);
    const dayStr = session.dayLeft <= 0 ? "D-DAY" : `D-${session.dayLeft}`;
    led.innerHTML = `
      <div class="d30-led-top">
        <span class="d30-day-badge" id="d30-day-badge">${dayStr}</span>
        <span class="d30-scout-chip">${isKo ? "스카우트 평가" : "Scout"} <strong>${session.scoutScore}</strong></span>
        <span class="d30-risk-chip">${isKo ? "일일 철회율" : "Pull Risk"} <strong>${(session.withdrawalRiskPerDay * 100).toFixed(1)}%</strong></span>
      </div>
      <div class="d30-progress-track"><div class="d30-progress-fill" style="width:${pct}%"></div></div>
    `;
    dialog.appendChild(led);

    // 2. Playback Controls
    const ctrlRow = document.createElement("div");
    ctrlRow.className = "d30-controls";

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.id = "d30-play-btn";
    playBtn.className = playing ? "" : "primary";
    playBtn.disabled = Boolean(session.finished || session.pendingChoice);
    playBtn.textContent = playing
      ? (isKo ? "⏸ 일시정지" : "⏸ Pause")
      : (isKo ? "▶ 진행" : "▶ Play");
    playBtn.addEventListener("click", () => {
      if (playing) {
        clearWindowTimer(timerRef);
        playing = false;
        render();
      } else {
        startPlayback();
        render();
      }
    });

    const stepBtn = document.createElement("button");
    stepBtn.type = "button";
    stepBtn.id = "d30-step-btn";
    stepBtn.disabled = Boolean(session.finished || session.pendingChoice);
    stepBtn.textContent = isKo ? "+1일" : "+1 Day";
    stepBtn.addEventListener("click", stepOnceAndRender);

    const speedBtn = document.createElement("button");
    speedBtn.type = "button";
    speedBtn.id = "d30-speed-btn";
    speedBtn.textContent = speedMult === 3 ? "⚡ 3x" : "1x";
    speedBtn.addEventListener("click", () => {
      speedMult = speedMult === 1 ? 3 : 1;
      if (playing) startPlayback();
      render();
    });

    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.id = "d30-skip-btn";
    skipBtn.disabled = Boolean(session.finished || session.pendingChoice);
    skipBtn.textContent = isKo ? "⏭ 이벤트까지" : "⏭ Next Event";
    skipBtn.addEventListener("click", skipToEventOrDeadline);

    ctrlRow.append(playBtn, stepBtn, speedBtn, skipBtn);
    dialog.appendChild(ctrlRow);

    // 3. Pending Decision Card (D-20 Media Play / D-11 Showcase)
    if (session.pendingChoice) {
      const box = document.createElement("div");
      box.className = "d30-choice-box";
      box.id = "d30-choice-box";
      const isMedia = session.pendingChoice === "media_d20";
      const h2 = document.createElement("h2");
      h2.style.cssText = "margin:0 0 6px; font-size:13px; border:0; padding:0;";
      h2.textContent = isMedia
        ? (isKo ? "📣 D-20 언론 플레이 선택" : "📣 D-20 Media Strategy")
        : (isKo ? "⚡ D-11 현지 쇼케이스 참가 여부" : "⚡ D-11 Overseas Showcase Invite");
      box.appendChild(h2);

      const desc = document.createElement("p");
      desc.className = "small";
      desc.style.cssText = "margin:0 0 8px; line-height:1.4;";
      desc.textContent = isMedia
        ? (isKo
            ? "공격적 언론 플레이로 오퍼 +10%·신규 구단 유입(45%)을 노릴지, 조용히 철회 위험을 낮출지 결정하세요."
            : "Push aggressive PR for +10% offers (with pullback risk) or hold quiet talks to halve withdrawal risk.")
        : (isKo
            ? "체력 -15를 소모해 쇼케이스에서 타구·투구를 과시(55% 확률 전체 +15% & 다크호스 참전)하거나 메디컬만 진행합니다."
            : "Spend 15 Stamina on a live showcase (55% +15% offers & new bidder) or preserve stamina.");
      box.appendChild(desc);

      const chBtns = document.createElement("div");
      chBtns.style.cssText = "display:grid; grid-template-columns:1fr 1fr; gap:6px;";
      const opts = isMedia
        ? [
            { id: "aggressive_pr", label: isKo ? "📣 공격적 언론 플레이" : "📣 Aggressive PR", cls: "primary" },
            { id: "quiet_talks", label: isKo ? "🤝 물밑 협상 (안전)" : "🤝 Quiet Talks (Safe)", cls: "" },
          ]
        : [
            { id: "join_showcase", label: isKo ? "⚡ 쇼케이스 참가 (-15 체력)" : "⚡ Showcase (-15 STA)", cls: "primary" },
            { id: "skip_medical_only", label: isKo ? "🩺 메디컬만 통과" : "🩺 Medical Only", cls: "" },
          ];
      for (const opt of opts) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.choiceOpt = opt.id;
        b.className = opt.cls;
        b.style.cssText = "padding:8px 6px; font-size:11.5px; font-weight:800;";
        b.textContent = opt.label;
        b.addEventListener("click", () => {
          const choice = session.pendingChoice;
          const r = resolveOverseasChoice(session, player, choice, opt.id);
          if (r.ok) {
            session.choices ??= {};
            session.choices[choice] = { option: opt.id, outcome: r.outcome };
            saveMarket();
          }
          sfx(r.outcome === "bad" ? "out" : "good");
          render();
        });
        chBtns.appendChild(b);
      }
      box.appendChild(chBtns);
      dialog.appendChild(box);
    }

    // 4. Ticker Feed
    const feed = document.createElement("div");
    feed.className = "d30-ticker-feed";
    for (const line of session.logs.slice(0, 6)) {
      const row = document.createElement("div");
      row.className = "d30-ticker-line";
      row.textContent = line;
      feed.appendChild(row);
    }
    dialog.appendChild(feed);

    // 5. Active Offer Cards
    const offersHeader = document.createElement("div");
    offersHeader.style.cssText = "display:flex; justify-content:space-between; align-items:center; margin:8px 0 4px; font-size:12px; font-weight:800;";
    offersHeader.innerHTML = `<span>${isKo ? "도착한 공식 오퍼" : "Active Offers"} (${session.activeOffers.length})</span><span class="muted small">${
      session.withdrawnOffers.length > 0
        ? (isKo ? `철회 ${session.withdrawnOffers.length}건` : `${session.withdrawnOffers.length} withdrawn`)
        : (isKo ? "대기 시 경쟁 +10% / 철회 위험" : "Wait: +10% war or pull risk")
    }</span>`;
    dialog.appendChild(offersHeader);

    const offersWrap = document.createElement("div");
    offersWrap.className = "d30-offers-list";
    if (session.activeOffers.length === 0) {
      const empty = document.createElement("div");
      empty.className = "small muted";
      empty.style.cssText = "padding:10px; text-align:center; background:var(--panel-2); border:1px dashed var(--border); border-radius:6px;";
      empty.textContent = session.finished
        ? (isKo ? "남은 해외 오퍼가 없습니다. 원 소속 구단에 잔류해 다음 시즌을 준비하세요." : "No remaining offers. Return to your current club.")
        : (isKo ? "입찰 진행 중 — 곧 해외 구단 스카우트 제안이 도착합니다." : "Waiting for incoming club bids...");
      offersWrap.appendChild(empty);
    } else {
      for (const offer of session.activeOffers) {
        const card = document.createElement("div");
        card.className = "d30-offer-card";
        card.dataset.offerId = offer.id;

        const useClause = Boolean(offer.canAttachMlbClause && clauseChoices.get(offer.id));
        const displayAnnual = useClause ? Math.round(offer.annualValue * 0.82) : offer.annualValue;
        const valText = formatDualOfferValue(displayAnnual, offer.league, isKo ? "ko" : "en");
        const stageBadge = offer.startStage === "mlb"
          ? (isKo ? "MLB 보장" : "MLB Major")
          : offer.startStage === "mlb_aaa"
            ? "AAA 스플릿"
            : offer.startStage === "mlb_aa"
              ? "AA"
              : (isKo ? "NPB 1군" : "NPB 1st");

        const top = document.createElement("div");
        top.className = "d30-offer-head";
        top.innerHTML = `
          <span class="d30-league-pill is-${offer.league}">${offer.league === "mlb" ? "🇺🇸 MLB" : "🇯🇵 NPB"} · ${stageBadge}</span>
          <strong>${offer.teamName}</strong>
          ${offer.bumpCount > 0 ? `<span class="d30-bump-tag">+${offer.bumpCount * 10}%</span>` : ""}
          ${offer.daysWaiting >= 4 ? `<span class="d30-warn-tag">${isKo ? "철회주의" : "Urgent"}</span>` : ""}
        `;
        card.appendChild(top);

        const finLine = document.createElement("div");
        finLine.className = "d30-offer-fin";
        finLine.textContent = isKo
          ? `${offer.years}년 총 ${formatDualOfferValue(displayAnnual * offer.years, offer.league, "ko")} (연 ${valText})`
          : `${offer.years}Y Contract · ${valText}/yr`;
        card.appendChild(finLine);

        if (offer.canAttachMlbClause) {
          const lbl = document.createElement("label");
          lbl.className = "d30-clause-toggle";
          const chk = document.createElement("input");
          chk.type = "checkbox";
          chk.dataset.npbClause = offer.id;
          chk.checked = useClause;
          chk.addEventListener("change", () => {
            clauseChoices.set(offer.id, chk.checked);
            saveMarket();
            render();
          });
          const sp = document.createElement("span");
          sp.textContent = isKo
            ? "연봉 -18% 조건부 · 2시즌 뒤 MLB 포스팅 보장 조항 삽입"
            : "-18% Salary · Guaranteed MLB Posting After 2 Seasons";
          lbl.append(chk, sp);
          card.appendChild(lbl);
        }

        const signBtn = document.createElement("button");
        signBtn.type = "button";
        signBtn.className = "primary d30-sign-btn";
        signBtn.dataset.signOffer = offer.id;
        signBtn.textContent = isKo ? "✍️ 즉시 계약 서명" : "✍️ Sign Contract Now";
        signBtn.addEventListener("click", () => {
          sfx("good");
          acceptOverseasOffer(player, offer, { useMlbClause: useClause });
          finishTransition();
        });
        card.appendChild(signBtn);

        offersWrap.appendChild(card);
      }
    }
    dialog.appendChild(offersWrap);

    // 6. Reserved Esc Guard Message + Safe Stay Exit
    const guardHint = document.createElement("div");
    guardHint.id = "overseas-esc-guard-msg";
    guardHint.className = "small";
    guardHint.style.cssText = "visibility:hidden; min-height:16px; margin-top:6px; color:var(--warn); font-weight:700;";
    guardHint.textContent = isKo
      ? "입찰이 진행 중입니다. 철회하려면 아래 잔류 버튼을 누르세요."
      : "Window active. Use the Stay button below to withdraw safely.";
    dialog.appendChild(guardHint);

    const footerRow = document.createElement("div");
    footerRow.style.cssText = "display:flex; gap:6px; margin-top:6px;";
    const stayBtn = document.createElement("button");
    stayBtn.type = "button";
    stayBtn.id = "overseas-safe-stay-btn";
    stayBtn.setAttribute("aria-describedby", "overseas-esc-guard-msg");
    stayBtn.style.cssText = "flex:1; padding:9px; font-weight:700;";
    stayBtn.textContent = isKo ? "해외 진출 철회 · 현 소속팀 잔류" : "Withdraw & Stay with Club";
    stayBtn.addEventListener("click", handleStay);
    footerRow.appendChild(stayBtn);

    if (kboReturnElig?.eligible) {
      const switchKbo = document.createElement("button");
      switchKbo.type = "button";
      switchKbo.style.cssText = "padding:9px; font-weight:700;";
      switchKbo.textContent = isKo ? "🇰🇷 KBO 복귀 보기" : "🇰🇷 KBO Return";
      switchKbo.addEventListener("click", () => {
        clearWindowTimer(timerRef);
        playing = false;
        kboOffers ??= generateKboReturnOffers(player);
        viewMode = "kbo_return";
        saveMarket();
        render();
      });
      footerRow.appendChild(switchKbo);
    }
    dialog.appendChild(footerRow);
  }

  function renderKboReturn() {
    const title = document.createElement("h1");
    title.id = "overseas-modal-title";
    title.className = "overseas-modal-title";
    title.textContent = isKo ? "🇰🇷 KBO 국내 복귀 FA 협상" : "🇰🇷 KBO Homecoming Free Agency";
    dialog.appendChild(title);

    const p = document.createElement("p");
    p.className = "small muted";
    p.style.cssText = "margin:0 0 10px; line-height:1.45;";
    p.textContent = isKo
      ? "친정 구단으로 낭만 복귀 시 영구결번 공헌도(+25점)와 명성 보너스를 획득합니다. 타 구단은 더 높은 연봉을 제시합니다."
      : "Returning to your original KBO club grants +25 Club Retired-Number bonus points.";
    dialog.appendChild(p);

    const list = document.createElement("div");
    list.className = "d30-offers-list";
    for (const off of kboOffers ?? []) {
      const card = document.createElement("div");
      card.className = "d30-offer-card";
      card.innerHTML = `
        <div class="d30-offer-head">
          <span class="d30-league-pill is-${off.isHomecoming ? "homecoming" : "kbo"}">${
            off.isHomecoming ? (isKo ? "🏠 친정 구단 · 영구결번 +25" : "🏠 Homecoming +25") : (isKo ? "KBO 경쟁 오퍼" : "KBO Offer")
          }</span>
          <strong>${off.teamName}</strong>
        </div>
        <div class="d30-offer-fin">${
          isKo
            ? `${off.years}년 총 ${(off.totalManWon / 10000).toFixed(1)}억 원 (연 ${off.annualSalaryManWon.toLocaleString()}만원)`
            : `${off.years}Y · ${off.annualSalaryManWon.toLocaleString()} (10K KRW/yr)`
        }</div>
      `;
      const signBtn = document.createElement("button");
      signBtn.type = "button";
      signBtn.className = off.isHomecoming ? "gold d30-sign-btn" : "primary d30-sign-btn";
      signBtn.dataset.kboReturnOffer = off.id;
      signBtn.textContent = isKo ? "✍️ KBO 복귀 계약 체결" : "✍️ Sign KBO Return Deal";
      signBtn.addEventListener("click", () => {
        sfx("good");
        acceptKboReturnOffer(player, off);
        finishTransition();
      });
      card.appendChild(signBtn);
      list.appendChild(card);
    }
    dialog.appendChild(list);

    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.style.cssText = "width:100%; padding:9px; margin-top:8px; font-weight:700;";
    backBtn.textContent = isKo ? "해외 리그 잔류 · 일반 오프시즌 진행" : "Stay Overseas";
    backBtn.addEventListener("click", handleStay);
    dialog.appendChild(backBtn);
  }

  function render() {
    dialog.innerHTML = "";
    if (viewMode === "gate") renderGate();
    else if (viewMode === "d30") renderD30();
    else renderKboReturn();
  }

  render();
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
}
