// 은퇴 레전드 드림팀 로스터 편성 (타자9+투수6) & CPU 18단계 도장깨기 뷰

import { state } from "../state.js";
import { getLocale } from "../i18n/index.js";
import { getClubById, opponentUniformColors } from "../data/teams.js";
import { getClubEmblemAsset, hasClubEmblemAsset } from "../assets/manifest.js";
import { loadRegressionMeta } from "../systems/regression.js";
import { sfx } from "../assets/audio.js";
import { createPOVScene, runInteractiveAtBat } from "../render/finalAnim.js";
import {
  BATTER_SLOTS,
  PITCHER_SLOTS,
  DREAM_CPU_STAGES,
  DREAM_TIERS,
  getDreamSlotLabel,
  backfillLegendCardsFromPlaques,
  isCardEligibleForSlot,
  assignCardToSlot,
  clearDreamSlot,
  autoAssignDreamLineup,
  computeDreamTeamSummary,
  isDreamStageUnlocked,
  createDreamMatch,
  stepDreamInning,
  resolveDreamClutch,
  simDreamMatchToEnd,
} from "../systems/dreamTeam.js";

let activeSubTab = "roster"; // "roster" | "quest"
let activeTier = "bronze";
let activeMatch = null;
let routeRef = null;

function btn(text, cls = "", onClick = null) {
  const b = document.createElement("button");
  b.type = "button";
  if (cls) b.className = cls;
  b.textContent = text;
  if (onClick) b.addEventListener("click", onClick);
  return b;
}

export function renderDreamTeam(root, route) {
  routeRef = route;
  if (!state.regression) loadRegressionMeta();
  const meta = state.regression;
  backfillLegendCardsFromPlaques(meta);

  const isKo = getLocale() === "ko";
  root.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.id = "dreamteam-root";
  wrap.className = "stack";

  const summary = computeDreamTeamSummary(meta);

  // Header
  const header = document.createElement("section");
  header.className = "panel dream-header-panel";
  header.style.padding = "10px 12px";

  const topRow = document.createElement("div");
  topRow.className = "dream-header-top";
  topRow.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;";

  const title = document.createElement("h2");
  title.style.cssText = "margin:0; font-size:16px;";
  title.textContent = isKo ? "🏟️ 레전드 드림팀 & CPU 도장깨기" : "🏟️ Legend Dream Team & CPU Quest";
  topRow.appendChild(title);

  const backBtn = btn(isKo ? "← 시작 화면" : "← Back", "", () => {
    sfx("click");
    activeMatch = null;
    route(state.player && state.season && !state.career?.ended ? "weekly" : "start");
  });
  backBtn.id = "dreamteam-back-btn";
  backBtn.style.cssText = "padding:6px 10px; font-size:11.5px;";
  topRow.appendChild(backBtn);
  header.appendChild(topRow);

  // Summary strip
  const synClub = summary.dominantClubId ? getClubById(summary.dominantClubId) : null;
  const synClubName = synClub ? (isKo ? synClub.shortNameKo || synClub.nameKo : synClub.shortNameEn || synClub.nameEn) : "-";
  const synLabel = summary.synergyBonusPct > 0
    ? `${synClubName} ×${summary.dominantCount} (+${summary.synergyBonusPct}%)`
    : (isKo ? "동일 구단 3명+ 시너지" : "3+ Same Club Synergy");

  const statsStrip = document.createElement("div");
  statsStrip.className = "dream-stats-strip";
  statsStrip.style.cssText = "display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:6px; font-size:11px;";
  for (const [lbl, val, col] of [
    [isKo ? "팀 평균 OVR" : "Team OVR", String(summary.teamOvr), "var(--accent)"],
    [isKo ? "편성" : "Lineup", `${summary.filledCount}/15`, "var(--accent-2)"],
    [isKo ? "팀 컬러" : "Synergy", synLabel, summary.synergyBonusPct > 0 ? "var(--good)" : "var(--muted)"],
    [isKo ? "회귀 RP" : "Rebirth Pts", `${meta.balance ?? 0}`, "var(--accent)"],
  ]) {
    const cell = document.createElement("div");
    cell.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:6px; text-align:center; overflow:hidden;";
    cell.innerHTML = `<div class="muted" style="font-size:10px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${lbl}</div>
      <div style="font-weight:800; font-size:12.5px; color:${col}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${val}</div>`;
    statsStrip.appendChild(cell);
  }
  header.appendChild(statsStrip);
  wrap.appendChild(header);

  // If a CPU quest match is active, render match arena
  if (activeMatch) {
    wrap.appendChild(renderMatchArena(activeMatch, meta, isKo, root, route));
    root.appendChild(wrap);
    return;
  }

  // Sub-tabs
  const tabBar = document.createElement("section");
  tabBar.className = "panel";
  tabBar.style.cssText = "padding:6px; display:grid; grid-template-columns:1fr 1fr; gap:6px;";

  const rosterTabBtn = btn(
    isKo ? `📋 로스터 편성 (${meta.legendCards.length}장)` : `📋 Roster (${meta.legendCards.length} Cards)`,
    activeSubTab === "roster" ? "primary" : "",
    () => { sfx("click"); activeSubTab = "roster"; renderDreamTeam(root, route); }
  );
  rosterTabBtn.id = "dreamteam-tab-roster";
  rosterTabBtn.style.cssText = "padding:8px; font-size:12.5px; font-weight:700;";

  const questTabBtn = btn(
    isKo ? `⚔️ CPU 도장깨기 (${meta.dreamTeam.clearedStages.length}/18)` : `⚔️ CPU Quest (${meta.dreamTeam.clearedStages.length}/18)`,
    activeSubTab === "quest" ? "primary" : "",
    () => { sfx("click"); activeSubTab = "quest"; renderDreamTeam(root, route); }
  );
  questTabBtn.id = "dreamteam-tab-quest";
  questTabBtn.style.cssText = "padding:8px; font-size:12.5px; font-weight:700;";

  tabBar.appendChild(rosterTabBtn);
  tabBar.appendChild(questTabBtn);
  wrap.appendChild(tabBar);

  if (activeSubTab === "roster") {
    wrap.appendChild(renderRosterPanel(meta, summary, isKo, root, route));
  } else {
    wrap.appendChild(renderQuestPanel(meta, summary, isKo, root, route));
  }

  root.appendChild(wrap);
}

function renderCardEmblem(clubId, size = 18) {
  if (clubId && hasClubEmblemAsset(clubId)) {
    const img = document.createElement("img");
    img.src = getClubEmblemAsset(clubId);
    img.width = size;
    img.height = size;
    img.alt = "";
    img.className = "pixel-canvas";
    img.style.flexShrink = "0";
    return img;
  }
  const sp = document.createElement("span");
  sp.textContent = "⚾";
  sp.style.fontSize = `${Math.max(12, size - 2)}px`;
  return sp;
}

function renderRosterPanel(meta, summary, isKo, root, route) {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px 12px";

  const ctrlRow = document.createElement("div");
  ctrlRow.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px; flex-wrap:wrap;";

  const hint = document.createElement("div");
  hint.className = "muted small";
  hint.style.fontSize = "11px";
  hint.textContent = meta.legendCards.length === 0
    ? (isKo ? "은퇴한 선수가 레전드 카드로 저장됩니다. 빈 자리는 대체 신인(OVR 42)이 뜁니다." : "Retired players become Legend Cards here. Empty slots use Replacement Rookies (OVR 42).")
    : (isKo ? "슬롯을 눌러 카드를 배치하세요. 이도류 카드는 투타 동시 배치(🔗)가 가능합니다." : "Tap any slot to assign a card. Two-Way legends can fill 1 batter + 1 pitcher slot (🔗).");
  ctrlRow.appendChild(hint);

  const autoBtn = btn(isKo ? "⚡ 추천 자동 편성" : "⚡ Auto Assign", "gold", () => {
    sfx("good");
    autoAssignDreamLineup(meta);
    renderDreamTeam(root, route);
  });
  autoBtn.id = "dreamteam-auto-assign-btn";
  autoBtn.disabled = meta.legendCards.length === 0;
  autoBtn.style.cssText = "padding:6px 10px; font-size:11.5px; font-weight:700;";
  ctrlRow.appendChild(autoBtn);
  panel.appendChild(ctrlRow);

  const cardsById = new Map(meta.legendCards.map((c) => [c.cardId, c]));
  const lineup = meta.dreamTeam?.lineup ?? {};

  const renderSlotSection = (titleText, slots) => {
    const secTitle = document.createElement("div");
    secTitle.style.cssText = "font-size:12px; font-weight:800; color:var(--accent-2); margin:8px 0 6px;";
    secTitle.textContent = titleText;
    panel.appendChild(secTitle);

    const grid = document.createElement("div");
    grid.className = "dreamteam-slot-grid";
    for (const slotKey of slots) {
      const cid = lineup[slotKey];
      const card = cid ? cardsById.get(cid) : null;
      const isLinked = Boolean(card && (summary.cardSlotCount[cid] ?? 0) >= 2);
      const isPit = PITCHER_SLOTS.includes(slotKey);
      const slotBtn = document.createElement("button");
      slotBtn.type = "button";
      slotBtn.className = `dreamteam-slot-card ${card ? "is-filled" : ""}`;
      slotBtn.dataset.slotKey = slotKey;

      const top = document.createElement("div");
      top.style.cssText = "display:flex; justify-content:space-between; align-items:center; width:100%; font-size:10.5px; font-weight:800;";
      top.innerHTML = `<span>${getDreamSlotLabel(slotKey, getLocale())}</span><span>${isLinked ? "🔗 " : ""}${card ? (isPit ? (card.pitOvr ?? card.ovr) : (card.batOvr ?? card.ovr)) : "42"}</span>`;
      slotBtn.appendChild(top);

      const mid = document.createElement("div");
      mid.style.cssText = "display:flex; align-items:center; gap:5px; width:100%; margin-top:4px; min-width:0;";
      if (card) {
        mid.appendChild(renderCardEmblem(card.clubId, 16));
        const nm = document.createElement("span");
        nm.style.cssText = "font-size:11.5px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;";
        nm.textContent = `#${card.jerseyNumber ?? 7} ${card.name}`;
        mid.appendChild(nm);
      } else {
        const nm = document.createElement("span");
        nm.className = "muted";
        nm.style.cssText = "font-size:11px;";
        nm.textContent = isKo ? "+ 대체 신인" : "+ Rookie";
        mid.appendChild(nm);
      }
      slotBtn.appendChild(mid);

      slotBtn.addEventListener("click", () => openSlotPickerModal(slotKey, meta, isKo, root, route));
      grid.appendChild(slotBtn);
    }
    panel.appendChild(grid);
  };

  renderSlotSection(isKo ? "🏏 타선 (9자리)" : "🏏 Batting Lineup (9)", BATTER_SLOTS);
  renderSlotSection(isKo ? "⚾ 투수진 (6자리)" : "⚾ Pitching Staff (6)", PITCHER_SLOTS);

  // Vault list
  const vaultTitle = document.createElement("div");
  vaultTitle.style.cssText = "font-size:12px; font-weight:800; color:var(--accent-2); margin:12px 0 6px;";
  vaultTitle.textContent = isKo ? `📦 레전드 카드 보관함 (${meta.legendCards.length}/40)` : `📦 Legend Vault (${meta.legendCards.length}/40)`;
  panel.appendChild(vaultTitle);

  if (meta.legendCards.length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted small";
    empty.style.cssText = "padding:10px; border:1px dashed var(--border); border-radius:6px; text-align:center;";
    empty.textContent = isKo ? "아직 보관된 은퇴 선수가 없습니다. 커리어를 완주하고 은퇴하면 자동 등록됩니다!" : "No retired legends yet. Finish a career to archive your first Legend Card!";
    panel.appendChild(empty);
  } else {
    const vaultGrid = document.createElement("div");
    vaultGrid.className = "dreamteam-vault-grid";
    for (const c of meta.legendCards) {
      const item = document.createElement("div");
      item.className = "dreamteam-vault-item";
      item.appendChild(renderCardEmblem(c.clubId, 18));
      const info = document.createElement("div");
      info.style.cssText = "flex:1; min-width:0;";
      const roleTxt = c.isTwoWay ? (isKo ? "이도류" : "2-Way") : c.role === "pitcher" ? c.pitcherRole : c.primaryPos;
      info.innerHTML = `<div style="font-weight:700; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">#${c.jerseyNumber ?? 7} ${c.name} ${c.isRetiredNumber ? "🏅" : ""}</div>
        <div class="muted" style="font-size:10px;">${roleTxt} · ${isKo ? c.clubNameKo : c.clubNameEn} · HoF ${c.hofScore ?? 0}</div>`;
      item.appendChild(info);
      const ovrBadge = document.createElement("span");
      ovrBadge.style.cssText = "font-weight:800; font-size:12px; color:var(--accent);";
      ovrBadge.textContent = `OVR ${c.ovr}`;
      item.appendChild(ovrBadge);
      vaultGrid.appendChild(item);
    }
    panel.appendChild(vaultGrid);
  }

  return panel;
}

function openSlotPickerModal(slotKey, meta, isKo, root, route) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  const dialog = document.createElement("div");
  dialog.className = "modal-dialog";
  dialog.style.maxWidth = "380px";

  const title = document.createElement("h3");
  title.style.cssText = "margin:0 0 8px; font-size:14px;";
  title.textContent = isKo ? `${getDreamSlotLabel(slotKey, "ko")} 선수 배치` : `Assign ${getDreamSlotLabel(slotKey, "en")}`;
  dialog.appendChild(title);

  const curId = meta.dreamTeam?.lineup?.[slotKey];
  if (curId) {
    const clearBtn = btn(isKo ? "대체 신인으로 비우기" : "Clear to Replacement Rookie", "", () => {
      clearDreamSlot(meta, slotKey);
      backdrop.remove();
      renderDreamTeam(root, route);
    });
    clearBtn.style.cssText = "width:100%; padding:8px; margin-bottom:8px; font-size:12px;";
    dialog.appendChild(clearBtn);
  }

  const eligible = meta.legendCards.filter((c) => isCardEligibleForSlot(c, slotKey));
  const list = document.createElement("div");
  list.style.cssText = "display:flex; flex-direction:column; gap:6px; max-height:280px; overflow-y:auto;";
  if (eligible.length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted small";
    empty.style.padding = "12px 0";
    empty.textContent = isKo ? "이 포지션에 배치 가능한 레전드 카드가 없습니다." : "No eligible Legend Cards for this slot.";
    list.appendChild(empty);
  } else {
    const isPit = PITCHER_SLOTS.includes(slotKey);
    for (const c of eligible) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = curId === c.cardId ? "primary" : "";
      row.style.cssText = "display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px; text-align:left;";
      const slotScore = isPit ? (c.pitOvr ?? c.ovr) : (c.batOvr ?? c.ovr);
      row.innerHTML = `<span style="font-weight:700; font-size:12px;">#${c.jerseyNumber ?? 7} ${c.name} (${c.isTwoWay ? "🔗2-Way" : c.primaryPos})</span><span style="font-weight:800; font-size:12px;">OVR ${slotScore}</span>`;
      row.addEventListener("click", () => {
        assignCardToSlot(meta, slotKey, c.cardId);
        backdrop.remove();
        renderDreamTeam(root, route);
      });
      list.appendChild(row);
    }
  }
  dialog.appendChild(list);

  const closeBtn = btn(isKo ? "닫기" : "Close", "", () => backdrop.remove());
  closeBtn.style.cssText = "width:100%; padding:8px; margin-top:10px;";
  dialog.appendChild(closeBtn);

  backdrop.appendChild(dialog);
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) backdrop.remove(); });
  document.body.appendChild(backdrop);
}

function renderQuestPanel(meta, summary, isKo, root, route) {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px 12px";

  const tierBar = document.createElement("div");
  tierBar.style.cssText = "display:flex; gap:5px; flex-wrap:wrap; margin-bottom:10px;";
  for (const tier of DREAM_TIERS) {
    const tBtn = btn(isKo ? tier.ko : tier.en, activeTier === tier.key ? "primary" : "", () => {
      sfx("click");
      activeTier = tier.key;
      renderDreamTeam(root, route);
    });
    tBtn.style.cssText = "padding:5px 9px; font-size:11.5px; font-weight:700;";
    tierBar.appendChild(tBtn);
  }
  panel.appendChild(tierBar);

  const stages = DREAM_CPU_STAGES.filter((s) => s.tier === activeTier);
  const list = document.createElement("div");
  list.style.cssText = "display:flex; flex-direction:column; gap:8px;";

  for (const st of stages) {
    const cleared = meta.dreamTeam.clearedStages.includes(st.id);
    const unlocked = isDreamStageUnlocked(st.id, meta);
    const row = document.createElement("div");
    row.style.cssText = "display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px; border:1px solid var(--border); border-radius:8px; background:var(--panel-2);";

    const info = document.createElement("div");
    info.style.cssText = "flex:1; min-width:0;";
    const gap = +(summary.teamOvr - st.targetOvr).toFixed(1);
    const gapTag = gap >= 0 ? `+${gap}` : `${gap}`;
    info.innerHTML = `<div style="font-weight:800; font-size:13px;">${cleared ? "✅ " : unlocked ? "" : "🔒 "}${isKo ? st.nameKo : st.nameEn}</div>
      <div class="muted" style="font-size:11px; margin-top:2px;">${isKo ? `목표 OVR ${st.targetOvr} (내 팀 ${gapTag}) · 첫 승 보상 +${st.rewardRp} RP` : `Target OVR ${st.targetOvr} (Diff ${gapTag}) · First Clear +${st.rewardRp} RP`}</div>`;
    row.appendChild(info);

    const playBtn = btn(
      cleared ? (isKo ? "재도전" : "Rematch") : unlocked ? (isKo ? "⚾ 도전" : "⚾ Challenge") : (isKo ? "잠김" : "Locked"),
      unlocked ? "primary" : "",
      () => {
        sfx("good");
        activeMatch = createDreamMatch(st.id, meta, getLocale());
        renderDreamTeam(root, route);
      }
    );
    playBtn.disabled = !unlocked;
    playBtn.dataset.stageId = st.id;
    playBtn.style.cssText = "padding:7px 12px; font-size:12px; font-weight:700; white-space:nowrap;";
    row.appendChild(playBtn);
    list.appendChild(row);
  }
  panel.appendChild(list);
  return panel;
}

function renderMatchArena(match, meta, isKo, root, route) {
  const panel = document.createElement("section");
  panel.id = "dreamteam-match-arena";
  panel.className = "panel";
  panel.style.padding = "12px";

  const head = document.createElement("div");
  head.style.cssText = "display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;";
  head.innerHTML = `<div style="font-weight:800; font-size:14px;">${match.cpuTeamName} (OVR ${match.cpuTeamOvr})</div>
    <div style="font-weight:800; font-size:16px; color:var(--accent);">${match.myScore} : ${match.cpuScore}</div>`;
  panel.appendChild(head);

  // Inning scoreboard
  const maxInn = Math.max(9, match.inningsCpu.length, match.inningsMy.length);
  const tblWrap = document.createElement("div");
  tblWrap.style.cssText = "overflow-x:auto; margin-bottom:10px;";
  const cols = Array.from({ length: maxInn }, (_, i) => `<th>${i + 1}</th>`).join("");
  const cpuCells = Array.from({ length: maxInn }, (_, i) => `<td>${match.inningsCpu[i] ?? "-"}</td>`).join("");
  const myCells = Array.from({ length: maxInn }, (_, i) => `<td>${match.inningsMy[i] ?? "-"}</td>`).join("");
  tblWrap.innerHTML = `<table class="dreamteam-boxscore">
    <thead><tr><th>TEAM</th>${cols}<th>R</th><th>H</th></tr></thead>
    <tbody>
      <tr><td>${isKo ? "CPU" : "CPU"}</td>${cpuCells}<td><strong>${match.cpuScore}</strong></td><td>${match.cpuHits}</td></tr>
      <tr><td><strong>${match.myTeamName}</strong></td>${myCells}<td><strong>${match.myScore}</strong></td><td>${match.myHits}</td></tr>
    </tbody>
  </table>`;
  panel.appendChild(tblWrap);

  // Pending clutch intervention
  if (match.pendingClutch && !match.finished) {
    panel.appendChild(renderClutchPanel(match, meta, isKo, root, route));
  } else if (!match.finished) {
    const ctrl = document.createElement("div");
    ctrl.style.cssText = "display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px; margin-bottom:10px;";

    const nextInnBtn = btn(isKo ? `▶ ${match.inning}회 진행` : `▶ Play Inn. ${match.inning}`, "primary", () => {
      sfx("click");
      stepDreamInning(match, { meta, allowClutch: true, locale: getLocale() });
      renderDreamTeam(root, route);
    });
    nextInnBtn.id = "dreamteam-next-inning-btn";
    nextInnBtn.style.cssText = "padding:9px; font-size:12px; font-weight:700;";

    const autoToClutchBtn = btn(isKo ? "⏩ 승부처까지" : "⏩ To Clutch", "gold", () => {
      sfx("click");
      let guard = 30;
      while (!match.finished && !match.pendingClutch && guard-- > 0) {
        stepDreamInning(match, { meta, allowClutch: true, locale: getLocale() });
      }
      renderDreamTeam(root, route);
    });
    autoToClutchBtn.id = "dreamteam-to-clutch-btn";
    autoToClutchBtn.style.cssText = "padding:9px; font-size:12px; font-weight:700;";

    const skipAllBtn = btn(isKo ? "⚡ 끝까지 스킵" : "⚡ Sim End", "", () => {
      sfx("click");
      simDreamMatchToEnd(match, meta, Math.random, getLocale());
      renderDreamTeam(root, route);
    });
    skipAllBtn.id = "dreamteam-sim-end-btn";
    skipAllBtn.style.cssText = "padding:9px; font-size:12px;";

    ctrl.appendChild(nextInnBtn);
    ctrl.appendChild(autoToClutchBtn);
    ctrl.appendChild(skipAllBtn);
    panel.appendChild(ctrl);
  } else {
    const resBanner = document.createElement("div");
    const won = match.winner === "my";
    resBanner.className = `notice ${won ? "good" : "bad"}`;
    resBanner.style.cssText = "margin-bottom:10px; font-weight:800; text-align:center;";
    resBanner.textContent = won
      ? (match.rewardEarnedRp > 0
          ? (isKo ? `🏆 승리! 첫 클리어 보상 +${match.rewardEarnedRp} RP 획득!` : `🏆 VICTORY! First-clear reward +${match.rewardEarnedRp} RP!`)
          : (isKo ? "🏆 승리! CPU 도장깨기 성공!" : "🏆 VICTORY!"))
      : (isKo ? "아쉬운 패배... 선수 카드를 강화해 다시 도전하세요!" : "Defeat — Upgrade your Legend lineup and try again!");
    panel.appendChild(resBanner);

    const endRow = document.createElement("div");
    endRow.style.cssText = "display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;";
    const retryBtn = btn(isKo ? "🔄 재도전" : "🔄 Rematch", "primary", () => {
      activeMatch = createDreamMatch(match.stageId, meta, getLocale());
      renderDreamTeam(root, route);
    });
    const listBtn = btn(isKo ? "📋 스테이지 목록" : "📋 Stage List", "", () => {
      activeMatch = null;
      renderDreamTeam(root, route);
    });
    endRow.appendChild(retryBtn);
    endRow.appendChild(listBtn);
    panel.appendChild(endRow);
  }

  // Highlight log
  const logBox = document.createElement("div");
  logBox.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:8px; max-height:170px; overflow-y:auto; font-size:11.5px;";
  if (match.log.length === 0) {
    logBox.innerHTML = `<div class="muted">${isKo ? "경기 진행 버튼을 눌러 시뮬레이션을 시작하세요." : "Press Play Inning to start the game."}</div>`;
  } else {
    for (const line of match.log) {
      const d = document.createElement("div");
      d.style.cssText = "padding:2px 0; border-bottom:1px dashed var(--border);";
      d.textContent = line;
      logBox.appendChild(d);
    }
  }
  panel.appendChild(logBox);

  return panel;
}

function renderClutchPanel(match, meta, isKo, root, route) {
  const cl = match.pendingClutch;
  const box = document.createElement("div");
  box.id = "dreamteam-clutch-box";
  box.style.cssText = "border:2px solid var(--accent); border-radius:8px; padding:10px; margin-bottom:10px; background:var(--panel-2);";

  const baseDesc = cl.bases.map((on, i) => (on ? (isKo ? `${i + 1}루` : `${i + 1}B`) : null)).filter(Boolean).join("·") || (isKo ? "주자 없음" : "Bases Empty");
  const title = document.createElement("div");
  title.style.cssText = "font-weight:800; font-size:13.5px; color:var(--accent); margin-bottom:4px;";
  title.textContent = isKo
    ? `⚡ 승부처! ${cl.inning}회${cl.isTop ? "초" : "말"} · ${cl.outs}아웃 · ${baseDesc}`
    : `⚡ CLUTCH! ${cl.inning}${cl.isTop ? "T" : "B"} · ${cl.outs} Out · ${baseDesc}`;
  box.appendChild(title);

  const sub = document.createElement("div");
  sub.className = "muted small";
  sub.style.marginBottom = "8px";
  sub.textContent = isKo
    ? `${cl.activeCard.name} (${cl.role === "batter" ? "타석" : "마운드"}) vs ${cl.oppPlayer.name}`
    : `${cl.activeCard.name} (${cl.role}) vs ${cl.oppPlayer.name}`;
  box.appendChild(sub);

  const stageHost = document.createElement("div");
  stageHost.hidden = true;
  box.appendChild(stageHost);

  const tacticHost = document.createElement("div");
  tacticHost.hidden = true;
  box.appendChild(tacticHost);

  const actionRow = document.createElement("div");
  actionRow.style.cssText = "display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px;";

  const directBtn = btn(isKo ? "🏏 직접 플레이" : "🏏 Direct Play", "primary", async () => {
    actionRow.hidden = true;
    actionRow.style.display = "none";
    tacticHost.hidden = true;
    stageHost.hidden = false;
    stageHost.innerHTML = "";
    const duelMode = cl.role === "pitcher" ? "pit" : "bat";
    const fakePlayer = {
      hand: cl.activeCard.bats === "L" || cl.activeCard.throws === "L" ? "left" : "right",
      batter: cl.activeCard.batter,
      pitcher: cl.activeCard.pitcher,
      pitches: cl.activeCard.pitches,
    };
    const scene = createPOVScene(duelMode, {
      player: fakePlayer,
      opponentColors: opponentUniformColors(match.stageDef),
      sceneBgm: "final",
      showOuts: true,
      showInlineControls: true,
    });
    stageHost.appendChild(scene.el);
    const paRes = await runInteractiveAtBat({
      scene,
      mode: duelMode,
      player: fakePlayer,
      initialBalls: 0,
      initialStrikes: 0,
      outs: cl.outs ?? 0,
      showOuts: true,
      showInlineControls: true,
      allowQuickSkip: true,
      autoFallbackResult: duelMode === "pit" ? "K" : "1B",
    });
    scene.destroy();
    resolveDreamClutch(match, {
      mode: "direct",
      directOutcome: paRes.outcomeType || "OUT",
      meta,
      locale: getLocale(),
    });
    renderDreamTeam(root, route);
  });
  directBtn.id = "dreamteam-clutch-direct-btn";

  const tacticBtn = btn(isKo ? "📋 전술 지시" : "📋 Tactical", "gold", () => {
    actionRow.hidden = true;
    actionRow.style.display = "none";
    tacticHost.hidden = false;
    tacticHost.innerHTML = "";
    const opts = cl.scenario?.tacticalOptions ?? [];
    if (opts.length === 0) {
      resolveDreamClutch(match, { mode: "auto", meta, locale: getLocale() });
      renderDreamTeam(root, route);
      return;
    }
    const grid = document.createElement("div");
    grid.style.cssText = "display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px;";
    for (const opt of opts) {
      const label = isKo ? (opt.labelKo || opt.labelEn) : (opt.labelEn || opt.labelKo);
      const ob = btn(label, "", () => {
        resolveDreamClutch(match, { mode: "tactical", optionId: opt.id, meta, locale: getLocale() });
        renderDreamTeam(root, route);
      });
      ob.style.cssText = "padding:7px; font-size:11.5px; font-weight:700;";
      grid.appendChild(ob);
    }
    tacticHost.appendChild(grid);
    const backModeBtn = btn(isKo ? "← 다른 방식 선택" : "← Back", "", () => {
      tacticHost.hidden = true;
      actionRow.hidden = false;
      actionRow.style.display = "grid";
    });
    backModeBtn.style.cssText = "width:100%; padding:6px; font-size:11px;";
    tacticHost.appendChild(backModeBtn);
  });
  tacticBtn.id = "dreamteam-clutch-tactic-btn";

  const autoBtn = btn(isKo ? "⚡ 자동 처리" : "⚡ Auto", "", () => {
    resolveDreamClutch(match, { mode: "auto", meta, locale: getLocale() });
    renderDreamTeam(root, route);
  });
  autoBtn.id = "dreamteam-clutch-auto-btn";

  actionRow.appendChild(directBtn);
  actionRow.appendChild(tacticBtn);
  actionRow.appendChild(autoBtn);
  box.appendChild(actionRow);
  return box;
}
