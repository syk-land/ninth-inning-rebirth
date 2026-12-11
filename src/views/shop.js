// 회귀(NewGame+) 상점 — 5탭 UI.
//
// 진입 경로:
//   1) 은퇴 패널의 "상점 보기" 버튼 (recordRun 이미 완료된 시점)
//   2) 메인 메뉴의 "회귀 상점" 버튼 (잔액/누적 > 0 일 때만 노출)
//
// 탭:
//   - talent  : 재능 슬롯 확장 (영구)
//   - cap     : stage cap 보너스 (영구, 그룹별 누적)
//   - start   : 시작 능력치 프리셋 (캐릭터당 1회)
//   - trait   : 특성 1~3장 (캐릭터당 1회)
//   - relic   : 유물 1~2개 (캐릭터당 1회)
//
// 효과 적용은 P3 (createPlayer 분기) 에서 다룬다 — 여기서는 메타만 갱신.

import { state, saveGame, pushToast } from "../state.js";
import { t, getLocale } from "../i18n/index.js";
import { localizedField } from "../data/dataLoader.js";
import { GEAR_SLOTS, GEAR_SLOT_LABELS, getGearSlot } from "../data/gearSlots.js";
import {
  loadRegressionMeta,
  spendBalance,
  purchasePermanent, setStartingStat, setTraits, setRelics, setEquippedGear,
  purchaseTrait, purchaseRelic,
} from "../systems/regression.js";
import {
  TALENT_SLOTS_TIERS, STAT_KEYS, STAT_CAP_STEP, statCapCost,
  STARTING_STAT_PRESETS, TRAITS, RELICS, isTraitUnlocked, relicCost, relicEffectValue,
} from "../data/shopCatalog.js";
import {
  getCareerShopCatalog,
  getItemPriceForStage,
  purchaseCareerShopItem,
  getUncontractedStaffBundleQuote,
  purchaseUncontractedStaffBundle,
  getCareerShopCartQuote,
  purchaseCareerShopCart,
  isMlbCurrencyStage,
  getGearDurabilityStatus,
} from "../systems/economy.js";
import { getSetting, setSetting } from "../systems/settings.js";
import { getIconAsset, hasClubEmblemAsset, getClubEmblemAsset } from "../assets/manifest.js";
import { getMasterDb } from "../data/dataLoader.js";
import { getClubById } from "../data/teams.js";
import { createNamedPlayerPortrait } from "../render/pixelPortrait.js";
import {
  META_ACHIEVEMENTS,
  getAchievementBonusTalentSlots,
  getUnlockedTrophyGearList,
  getActiveTrophyGearList,
  getTrophyGearBonuses,
} from "../systems/achievements.js";

let shopMode = "rebirth"; // "rebirth" | "career"
let activeTab = "gear";
let careerCategory = "staff";
let routeRef = null;
const careerCart = new Set();

export function clearCareerShopCart() {
  careerCart.clear();
}

export function setShopMode(mode) {
  shopMode = mode === "career" ? "career" : "rebirth";
}

export function renderShop(root, route, opts = {}) {
  routeRef = route;
  if (opts?.mode) setShopMode(opts.mode);
  if (opts?.tab) activeTab = opts.tab;
  if (!state.regression) loadRegressionMeta();
  const activeCareer = Boolean(state.player && state.season && !state.career?.ended);
  if (!activeCareer && shopMode === "career") shopMode = "rebirth";

  root.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "stack";

  wrap.appendChild(renderHeader());
  wrap.appendChild(renderTabBar());
  wrap.appendChild(renderTabContent());

  root.appendChild(wrap);
}

function renderHeader() {
  const panel = document.createElement("section");
  panel.className = "panel shop-header-panel";
  panel.dataset.mode = shopMode;
  panel.style.padding = "10px";

  const top = document.createElement("div");
  top.className = "shop-header-top";
  top.style.cssText = "display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;";

  const title = document.createElement("h2");
  title.style.cssText = "margin:0; font-size:15px;";
  title.textContent = shopMode === "career"
    ? (getLocale() === "ko" ? "연봉 상점 (스태프 · 라이프 · 기부)" : "Career Cash Shop (28 Items)")
    : t("shop.title");
  top.appendChild(title);

  const controls = document.createElement("div");
  controls.style.cssText = "display:flex; gap:6px; align-items:center;";
  const activeCareer = Boolean(state.player && state.season && !state.career?.ended);
  if (activeCareer) {
    const modeBtn = document.createElement("button");
    modeBtn.type = "button";
    modeBtn.style.cssText = "padding:6px 10px; font-size:11px;";
    modeBtn.textContent = shopMode === "career"
      ? (getLocale() === "ko" ? "회귀 상점 전환" : "Rebirth Shop")
      : (getLocale() === "ko" ? "연봉 상점 전환" : "Career Cash Shop");
    modeBtn.addEventListener("click", () => {
      shopMode = shopMode === "career" ? "rebirth" : "career";
      renderShop(document.getElementById("view-root"), routeRef);
    });
    controls.appendChild(modeBtn);
  }

  const backBtn = document.createElement("button");
  backBtn.type = "button";
  backBtn.textContent = activeCareer
    ? (getLocale() === "ko" ? "경기 화면으로" : "Back to Clubhouse")
    : t("shop.backToMenu");
  backBtn.style.cssText = "padding:6px 10px; font-size:11px;";
  backBtn.addEventListener("click", () => routeRef(activeCareer ? "weekly" : "menu"));
  controls.appendChild(backBtn);
  top.appendChild(controls);

  panel.appendChild(top);

  if (shopMode === "career" && activeCareer) {
    const isMlb = isMlbCurrencyStage(state.player.stage);
    const isKo = getLocale() === "ko";
    const rawMoney = Math.round(state.player.money ?? 0);
    const moneyText = isKo
      ? `${rawMoney.toLocaleString()}${isMlb ? "만$" : "만원"}`
      : (isMlb ? `$${(rawMoney * 10).toLocaleString()}K` : `${(rawMoney * 10).toLocaleString()}K KRW`);
    const cashBar = document.createElement("div");
    cashBar.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:8px; display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; font-size:12px;";
    cashBar.innerHTML = `<span>${isKo ? "보유 자산" : "Cash"}: <strong>${moneyText}</strong></span><span>${isKo ? "구단 신뢰도" : "Club Trust"}: <strong>${state.player.clubTrust ?? 50}</strong></span>`;
    panel.appendChild(cashBar);
    return panel;
  }

  if (activeTab === "gear") {
    top.style.marginBottom = "0";
    return panel;
  }

  // 잔액 / 누적 / 회귀 횟수
  const m = state.regression;
  const stats = document.createElement("div");
  stats.className = "shop-stats-strip";
  stats.style.cssText = "display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; font-size:11px;";
  for (const [labelKey, val, color] of [
    ["shop.balance",     m.balance,     "var(--accent)"],
    ["shop.totalEarned", m.totalEarned, "var(--accent-2)"],
    ["shop.runs",        m.runs,        "var(--muted)"],
  ]) {
    const cell = document.createElement("div");
    cell.className = "shop-stat-cell";
    cell.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:6px; text-align:center;";
    cell.innerHTML = `<div class="muted" style="font-size:10px;">${t(labelKey)}</div>
      <div class="shop-stat-val" style="font-weight:700; font-size:14px; color:${color};">${val}</div>`;
    stats.appendChild(cell);
  }
  panel.appendChild(stats);

  return panel;
}

function renderTabBar() {
  const panel = document.createElement("section");
  panel.className = "panel shop-tabbar-panel";
  panel.style.padding = "6px";

  const row = document.createElement("div");
  if (shopMode === "career") {
    if (careerCategory === "gear") careerCategory = "staff";
    row.style.cssText = "display:grid; grid-template-columns:repeat(3, 1fr); gap:4px;";
    const cats = [
      { key: "staff", ko: "스태프(8)", en: "Staff (8)", icon: "shop_coach_whistle" },
      { key: "lifestyle", ko: "주거/차량(10)", en: "Lifestyle (10)", icon: "trait_badge_gold" },
      { key: "philanthropy", ko: "기부/회식(10)", en: "Charity (10)", icon: "honor_retired_plaque" },
    ];
    for (const c of cats) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.style.cssText = "padding:7px 4px; font-size:11px; min-width:0; display:inline-flex; align-items:center; justify-content:center; gap:4px;";
      const cIco = document.createElement("img");
      cIco.className = "pixel-canvas";
      cIco.width = 16;
      cIco.height = 16;
      cIco.alt = "";
      cIco.src = getIconAsset(c.icon);
      btn.appendChild(cIco);
      const cSpan = document.createElement("span");
      cSpan.textContent = getLocale() === "ko" ? c.ko : c.en;
      btn.appendChild(cSpan);
      if (careerCategory === c.key) btn.classList.add("primary");
      btn.addEventListener("click", () => {
        careerCategory = c.key;
        renderShop(document.getElementById("view-root"), routeRef);
      });
      row.appendChild(btn);
    }
    panel.appendChild(row);
    return panel;
  }

  row.className = "shop-tabbar-rebirth";
  row.style.cssText = "display:grid; grid-template-columns:repeat(6, 1fr); gap:3px;";

  const tabs = [
    { key: "gear",   labelKey: "shop.tabGear" },
    { key: "cap",    labelKey: "shop.tabCap" },
    { key: "start",  labelKey: "shop.tabStart" },
    { key: "trait",  labelKey: "shop.tabTrait" },
    { key: "relic",  labelKey: "shop.tabRelic" },
    { key: "ach",    labelKo: "🏆 업적", labelEn: "🏆 Goals" },
  ];
  for (const tab of tabs) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = tab.labelKey ? t(tab.labelKey) : (getLocale() === "ko" ? tab.labelKo : tab.labelEn);
    btn.style.cssText = "padding:8px 2px; font-size:11px; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;";
    if (activeTab === tab.key) btn.classList.add("primary");
    btn.addEventListener("click", () => {
      activeTab = tab.key;
      renderShop(document.getElementById("view-root"), routeRef);
    });
    row.appendChild(btn);
  }
  panel.appendChild(row);
  return panel;
}

function renderTabContent() {
  if (shopMode === "career") return renderCareerShopTab();
  if (activeTab === "gear")   return renderGearTab();
  if (activeTab === "cap")    return renderCapTab();
  if (activeTab === "start")  return renderStartTab();
  if (activeTab === "trait")  return renderTraitTab();
  if (activeTab === "relic")  return renderRelicTab();
  if (activeTab === "ach")    return renderAchievementsTab();
  return renderGearTab();
}

let achSubTab = "goals"; // "goals" | "codex"

function renderAchievementsTab() {
  const isKo = getLocale() === "ko";
  const meta = state.regression;
  const unlocked = new Set(meta?.unlockedItems ?? []);
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px";

  const subBar = document.createElement("div");
  subBar.style.cssText = "display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:10px;";
  for (const st of [
    { key: "goals", ko: `🏆 회차 업적 (${META_ACHIEVEMENTS.length})`, en: `🏆 Career Goals (${META_ACHIEVEMENTS.length})` },
    { key: "codex", ko: "📖 라이벌 · 구단 도감", en: "📖 Rivals & Clubs Codex" },
  ]) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = isKo ? st.ko : st.en;
    b.style.cssText = "padding:7px; font-size:12px; font-weight:800;";
    if (achSubTab === st.key) b.classList.add("primary");
    b.addEventListener("click", () => {
      achSubTab = st.key;
      renderShop(document.getElementById("view-root"), routeRef);
    });
    subBar.appendChild(b);
  }
  panel.appendChild(subBar);

  if (achSubTab === "codex") {
    const db = getMasterDb();
    const allNamed = db?.namedPlayers?.all ?? [];
    const ledger = meta?.nemesisLedger ?? {};
    const metIds = new Set([
      ...Object.keys(ledger),
      ...(Array.isArray(meta?.metRivalIds) ? meta.metRivalIds : []),
    ].filter(Boolean));

    const metList = allNamed.filter((p) => metIds.has(p.id));
    const unseenSample = allNamed.filter((p) => !metIds.has(p.id)).slice(0, Math.max(8, 20 - metList.length));
    const displayList = [...metList, ...unseenSample];

    const rHead = document.createElement("div");
    rHead.style.cssText = "font-size:12.5px; font-weight:800; color:var(--accent-2); margin:2px 0 6px;";
    rHead.textContent = isKo
      ? `네임드 라이벌 도감 (${metList.length} / ${allNamed.length || 150}명 조우)`
      : `Named Rivals Codex (${metList.length} / ${allNamed.length || 150} Met)`;
    panel.appendChild(rHead);

    const rGrid = document.createElement("div");
    rGrid.style.cssText = "display:grid; grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:6px; margin-bottom:12px;";
    for (const np of displayList) {
      const isMet = metIds.has(np.id);
      const isAvenged = Boolean(ledger[np.id]?.avenged) || (ledger[np.id]?.avengedCount ?? 0) > 0;
      const card = document.createElement("div");
      card.className = `codex-rival-card${isMet ? "" : " is-locked"}`;
      const portrait = createNamedPlayerPortrait(np, { size: 42, expressionKey: isMet ? (isAvenged ? "tired" : "clutch") : "neutral" });
      if (!isMet && portrait && portrait.style) {
        portrait.style.filter = "brightness(0)";
        portrait.style.opacity = "0.72";
      }
      const info = document.createElement("div");
      info.style.cssText = "min-width:0; flex:1;";
      const nm = isMet ? (isKo ? np.nameKo : np.nameEn) : "???";
      const nick = isMet ? (isKo ? (np.nicknameKo || np.archetype) : np.archetype) : (isKo ? "??? · 미조우" : "??? · Unknown");
      info.innerHTML = `<div style="font-weight:800; font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${isMet && isAvenged ? "⚔️ " : ""}${nm}</div><div class="muted" style="font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${nick}</div>`;
      card.append(portrait, info);
      rGrid.appendChild(card);
    }
    panel.appendChild(rGrid);

    // 거쳐간 구단 & 영구결번 엠블럼 도감 (다회차 누적 visitedClubs 포함)
    const visitedClubs = new Set([
      ...(Array.isArray(meta?.visitedClubs) ? meta.visitedClubs : []),
      ...Object.keys(meta?.hallOfRecords ?? {}),
      ...(state.player?.careerHistory ?? []).map((h) => h?.clubId).filter(Boolean),
      state.player?.clubId,
    ].filter(Boolean));
    const cHead = document.createElement("div");
    cHead.style.cssText = "font-size:12.5px; font-weight:800; color:var(--accent-2); margin:4px 0 6px;";
    cHead.textContent = isKo
      ? `거쳐간 구단 · 영구결번 엠블럼 (${visitedClubs.size}개)`
      : `Visited & Retired Clubs (${visitedClubs.size})`;
    panel.appendChild(cHead);

    const cRow = document.createElement("div");
    cRow.style.cssText = "display:flex; flex-wrap:wrap; gap:6px;";
    if (visitedClubs.size === 0) {
      const empty = document.createElement("span");
      empty.className = "muted small";
      empty.textContent = isKo ? "시즌을 진행하며 구단 엠블럼을 수집하세요." : "Play seasons to collect club emblems.";
      cRow.appendChild(empty);
    } else {
      for (const cid of visitedClubs) {
        const clubObj = getClubById(cid);
        const clubLabel = clubObj
          ? (isKo ? (clubObj.nameKo || clubObj.shortNameKo || cid) : (clubObj.nameEn || clubObj.shortNameEn || cid))
          : cid;
        const badge = document.createElement("span");
        badge.className = "codex-club-pill";
        if (hasClubEmblemAsset(cid)) {
          const img = document.createElement("img");
          img.className = "pixel-canvas";
          img.width = 18;
          img.height = 18;
          img.alt = "";
          img.src = getClubEmblemAsset(cid);
          badge.appendChild(img);
        }
        badge.appendChild(document.createTextNode(clubLabel));
        cRow.appendChild(badge);
      }
    }
    panel.appendChild(cRow);
    return panel;
  }

  const bonusSlots = getAchievementBonusTalentSlots(meta);
  const trophies = getUnlockedTrophyGearList(meta);
  const activeGears = getActiveTrophyGearList(state.player, meta);
  const gearCounts = t("shop.gearCounts", { owned: trophies.length, equipped: activeGears.length });
  const summary = document.createElement("div");
  summary.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:8px; margin-bottom:10px; font-size:12px; display:flex; flex-wrap:wrap; gap:10px; justify-content:space-between;";
  summary.innerHTML = isKo
    ? `<span>달성 업적: <strong>${META_ACHIEVEMENTS.filter(a => unlocked.has(a.id)).length} / ${META_ACHIEVEMENTS.length}</strong></span><span>회차 재능 슬롯: <strong>+${bonusSlots}</strong> (업적 전용 · 2회차 +1 · 5회차 +2)</span><span>${gearCounts}</span>`
    : `<span>Unlocked: <strong>${META_ACHIEVEMENTS.filter(a => unlocked.has(a.id)).length} / ${META_ACHIEVEMENTS.length}</strong></span><span>Bonus Talent Slots: <strong>+${bonusSlots}</strong> (Achievements only)</span><span>${gearCounts}</span>`;
  panel.appendChild(summary);

  // 업적/대회 장비 미니 진열장 (미획득 실루엣 → 획득 시 황금 컬러 점등)
  const shelf = document.createElement("div");
  shelf.style.cssText = "display:grid; grid-template-columns:repeat(auto-fill, minmax(44px, 1fr)); gap:5px; margin-bottom:10px; padding:8px; background:#fff9ea; border:2px solid #4a3321; border-radius:8px;";
  for (const ach of META_ACHIEVEMENTS.filter((a) => a.trophy?.icon)) {
    const done = unlocked.has(ach.id);
    const slot = document.createElement("div");
    slot.title = isKo ? `${ach.trophy.nameKo} — ${ach.trophy.descKo}` : `${ach.trophy.nameEn} — ${ach.trophy.descEn}`;
    slot.style.cssText = `display:flex; flex-direction:column; align-items:center; justify-content:center; padding:4px; border-radius:6px; border:1.5px solid ${done ? "#d97706" : "#d6c39c"}; background:${done ? "#fef3c7" : "#f5efe0"};`;
    const img = document.createElement("img");
    img.src = ach.trophy.icon;
    img.alt = isKo ? ach.trophy.nameKo : ach.trophy.nameEn;
    img.className = "pixel-canvas";
    img.style.cssText = `width:36px; height:36px; object-fit:contain; ${done ? "" : "filter:brightness(0) opacity(0.28);"}`;
    slot.appendChild(img);
    shelf.appendChild(slot);
  }
  panel.appendChild(shelf);

  const grid = document.createElement("div");
  grid.style.cssText = "display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:8px;";
  for (const ach of META_ACHIEVEMENTS) {
    const done = unlocked.has(ach.id);
    const card = document.createElement("div");
    card.style.cssText = `display:flex; align-items:center; gap:8px; padding:8px 10px; border-radius:8px; border:2px solid ${done ? "#1d522b" : "#c8b792"}; background:${done ? "#ecfdf5" : "#fff9ea"}; font-size:12px;`;
    if (ach.trophy?.icon) {
      const ico = document.createElement("img");
      ico.src = ach.trophy.icon;
      ico.alt = "";
      ico.className = "pixel-canvas";
      ico.style.cssText = `width:38px; height:38px; flex-shrink:0; object-fit:contain; ${done ? "" : "filter:brightness(0) opacity(0.3);"}`;
      card.appendChild(ico);
    }
    const body = document.createElement("div");
    body.style.cssText = "min-width:0; flex:1;";
    body.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:3px;">
        <strong style="color:${done ? "#166534" : "#3b2412"};">${done ? "✅ " : "🔒 "}${isKo ? ach.nameKo : ach.nameEn}</strong>
      </div>
      <div class="muted" style="font-size:11px; margin-bottom:4px;">${isKo ? ach.condKo : ach.condEn}</div>
      <div style="font-size:11px; font-weight:700; color:#b45309;">🎁 ${isKo ? ach.rewardKo : ach.rewardEn}</div>
    `;
    card.appendChild(body);
    grid.appendChild(card);
  }
  panel.appendChild(grid);
  return panel;
}

function formatShopMoney(amount, currency, loc) {
  const n = Math.round(Number(amount ?? 0));
  if (currency === "USD_MAN") {
    return loc === "ko" ? `${n.toLocaleString()}만$` : `$${(n * 10).toLocaleString()}K`;
  }
  return loc === "ko" ? `${n.toLocaleString()}만원` : `${(n * 10).toLocaleString()}K KRW`;
}

function renderCareerShopTab() {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px";
  const p = state.player;
  if (!p) return panel;
  const loc = getLocale();
  const isKo = loc === "ko";
  const ownedSet = new Set(p.ownedShopItems ?? []);
  for (const id of [...careerCart]) {
    if (ownedSet.has(id)) careerCart.delete(id);
  }

  if (careerCategory === "staff") {
    const bundleQuote = getUncontractedStaffBundleQuote(p);
    const banner = document.createElement("div");
    banner.id = "staff-bundle-banner";
    banner.className = "staff-bundle-banner";
    if (bundleQuote.count > 0) {
      const priceText = formatShopMoney(bundleQuote.discountedTotal, bundleQuote.currency, loc);
      const rawText = formatShopMoney(bundleQuote.rawTotal, bundleQuote.currency, loc);
      const savedText = formatShopMoney(bundleQuote.savedAmount, bundleQuote.currency, loc);
      banner.innerHTML = `
        <div class="staff-bundle-info">
          <div class="staff-bundle-title">📦 ${
            isKo
              ? `미계약 스태프 ${bundleQuote.count}명 일괄 계약${bundleQuote.discountPct > 0 ? ` (${bundleQuote.discountPct}% 번들 할인)` : ""}`
              : `Hire All ${bundleQuote.count} Uncontracted Staff${bundleQuote.discountPct > 0 ? ` (${bundleQuote.discountPct}% Off)` : ""}`
          }</div>
          <div class="staff-bundle-sub">${
            bundleQuote.discountPct > 0
              ? (isKo ? `정가 <s>${rawText}</s> → <strong>${priceText}</strong> (${savedText} 절약)` : `<s>${rawText}</s> → <strong>${priceText}</strong> (Save ${savedText})`)
              : (isKo ? `총 ${priceText}` : `Total ${priceText}`)
          }</div>
        </div>
      `;
      const hireAllBtn = document.createElement("button");
      hireAllBtn.type = "button";
      hireAllBtn.id = "buy-staff-bundle-btn";
      hireAllBtn.className = bundleQuote.canAfford ? "primary" : "";
      hireAllBtn.disabled = !bundleQuote.canAfford;
      hireAllBtn.textContent = isKo ? `일괄 계약 (${priceText})` : `Hire All (${priceText})`;
      hireAllBtn.addEventListener("click", () => {
        const res = purchaseUncontractedStaffBundle(p);
        if (res.ok) {
          pushToast(
            isKo
              ? `스태프 ${res.count}명 일괄 계약 완료! (${formatShopMoney(res.savedAmount, res.currency, loc)} 절약)`
              : `Hired ${res.count} staff (${res.discountPct}% bundle)!`,
            "good"
          );
          saveGame();
          renderShop(document.getElementById("view-root"), routeRef);
        }
      });
      banner.appendChild(hireAllBtn);
    } else {
      banner.innerHTML = `<div class="staff-bundle-info"><div class="staff-bundle-title">✅ ${
        isKo ? "모든 전담 스태프가 이번 시즌 계약 완료 상태입니다." : "All eligible staff are contracted this season."
      }</div></div>`;
    }
    panel.appendChild(banner);
  }

  const items = getCareerShopCatalog(p.stage, careerCategory);
  const buyableUnownedInTab = items.filter((it) => it.durationType !== "consumable_event" && !ownedSet.has(it.id));

  const cartToolbar = document.createElement("div");
  cartToolbar.className = "shop-cart-toolbar";
  const addTabBtn = document.createElement("button");
  addTabBtn.type = "button";
  addTabBtn.id = "shop-cart-add-tab-btn";
  addTabBtn.disabled = buyableUnownedInTab.length === 0;
  addTabBtn.textContent = isKo ? `🛒 현재 탭 미보유 ${buyableUnownedInTab.length}개 장바구니 담기` : `🛒 Add ${buyableUnownedInTab.length} Tab Items to Cart`;
  addTabBtn.addEventListener("click", () => {
    for (const it of buyableUnownedInTab) careerCart.add(it.id);
    renderShop(document.getElementById("view-root"), routeRef);
  });
  const cartStat = document.createElement("span");
  cartStat.className = "small muted";
  cartStat.textContent = isKo ? `장바구니: ${careerCart.size}개` : `Cart: ${careerCart.size}`;
  cartToolbar.append(addTabBtn, cartStat);
  panel.appendChild(cartToolbar);

  const grid = document.createElement("div");
  grid.className = "shop-items-grid";
  for (const item of items) {
    const owned = item.durationType !== "consumable_event" && ownedSet.has(item.id);
    const { price, currency } = getItemPriceForStage(item, p.stage);
    const canBuy = !owned && (p.money ?? 0) >= price;
    const inCart = !owned && careerCart.has(item.id);
    const costLabel = formatShopMoney(price, currency, loc);

    let cartBtn = null;
    if (!owned) {
      cartBtn = document.createElement("button");
      cartBtn.type = "button";
      cartBtn.className = `shop-cart-toggle ${inCart ? "is-in-cart" : ""}`;
      cartBtn.dataset.cartItem = item.id;
      cartBtn.textContent = inCart ? (isKo ? "✓ 담김" : "✓ In Cart") : (isKo ? "+ 담기" : "+ Cart");
      cartBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (careerCart.has(item.id)) careerCart.delete(item.id);
        else careerCart.add(item.id);
        renderShop(document.getElementById("view-root"), routeRef);
      });
    }

    grid.appendChild(makeShopCard({
      title: localizedField(item, "name", loc),
      desc: (() => {
        const baseDesc = isKo ? (item.descKo || "") : `${item.subType?.toUpperCase() || item.category} (${costLabel})`;
        const dur = getGearDurabilityStatus(p, item.id);
        if (!dur) return baseDesc;
        const durText = owned
          ? (isKo ? ` [내구도 ${dur.current}/${dur.max}]` : ` [Dur ${dur.current}/${dur.max}]`)
          : (isKo ? ` [내구도 ${dur.max}]` : ` [Dur ${dur.max}]`);
        return baseDesc + durText;
      })(),
      cost: costLabel,
      rawCostLabel: true,
      iconKey: pickCareerShopIconKey(item),
      state: owned ? "owned" : (canBuy ? "buyable" : "insufficient"),
      actionSlot: cartBtn,
      onClick: () => {
        const res = purchaseCareerShopItem(p, item.id);
        if (res.ok) {
          careerCart.delete(item.id);
          saveGame();
          renderShop(document.getElementById("view-root"), routeRef);
        }
      },
    }));
  }
  panel.appendChild(grid);

  if (careerCart.size > 0) {
    const cartQuote = getCareerShopCartQuote(p, [...careerCart]);
    const bar = document.createElement("div");
    bar.id = "shop-cart-checkout-bar";
    bar.className = "shop-cart-bar";
    const totalLabel = formatShopMoney(cartQuote.totalPrice, cartQuote.currency, loc);
    bar.innerHTML = `<div class="shop-cart-summary"><strong>🛒 ${
      isKo ? `선택한 ${cartQuote.count}개 품목` : `${cartQuote.count} Selected`
    }</strong> · <span style="color:${cartQuote.canAfford ? "var(--good)" : "var(--bad)"}; font-weight:800;">${totalLabel}</span></div>`;

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex; gap:6px; flex-shrink:0;";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.id = "shop-cart-clear-btn";
    clearBtn.textContent = isKo ? "비우기" : "Clear";
    clearBtn.addEventListener("click", () => {
      careerCart.clear();
      renderShop(document.getElementById("view-root"), routeRef);
    });

    const buyBtn = document.createElement("button");
    buyBtn.type = "button";
    buyBtn.id = "shop-cart-buy-btn";
    buyBtn.className = cartQuote.canAfford ? "primary" : "";
    buyBtn.disabled = !cartQuote.canAfford;
    buyBtn.textContent = isKo ? `${cartQuote.count}개 일괄 결제 (${totalLabel})` : `Buy ${cartQuote.count} (${totalLabel})`;
    buyBtn.addEventListener("click", () => {
      const res = purchaseCareerShopCart(p, [...careerCart]);
      if (res.ok) {
        careerCart.clear();
        pushToast(
          isKo ? `장바구니 ${res.count}개 품목 일괄 구매 완료!` : `Purchased ${res.count} cart items!`,
          "good"
        );
        saveGame();
        renderShop(document.getElementById("view-root"), routeRef);
      }
    });

    actions.append(clearBtn, buyBtn);
    bar.appendChild(actions);
    panel.appendChild(bar);
  }

  return panel;
}

function renderGearSummary(equipped, bonuses, locale) {
  const summary = document.createElement("div");
  summary.style.cssText = "background:var(--panel-2); border:1px solid var(--border); border-radius:6px; padding:8px 10px; margin-bottom:10px; font-size:12px;";

  const title = document.createElement("h3");
  title.style.cssText = "margin:0; font-size:13px;";
  title.textContent = t("shop.gearEquipped");
  summary.appendChild(title);

  const slots = document.createElement("dl");
  slots.style.cssText = "display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:5px; margin:6px 0 8px;";
  for (const slot of GEAR_SLOTS) {
    const cell = document.createElement("div");
    cell.style.cssText = "border:1px solid var(--border); border-radius:6px; padding:4px 6px;";
    const label = document.createElement("dt");
    label.className = "muted";
    label.textContent = GEAR_SLOT_LABELS[slot][locale];

    const trophy = equipped.get(slot);
    const name = document.createElement("dd");
    name.style.cssText = "margin:0; font-weight:700;";
    name.textContent = trophy ? localizedField(trophy, "name", locale) : t("shop.gearEmpty");
    cell.append(label, name);
    slots.appendChild(cell);
  }
  summary.appendChild(slots);

  const totals = Object.entries(bonuses).map(([key, value]) => {
    const isPercent = key.endsWith("Pct");
    const label = isPercent ? t("shop.gearBonus." + key) : t("stat." + key.replace(/Bonus$/, ""));
    return `${label} ${value >= 0 ? "+" : ""}${value}${isPercent ? "%" : ""}`;
  });
  const heading = document.createElement("strong");
  heading.textContent = t("shop.gearBonusTotal");
  const total = document.createElement("div");
  total.className = "gear-bonus-list";
  for (const bonus of totals) {
    const chip = document.createElement("span");
    chip.className = "gear-bonus-chip";
    chip.textContent = bonus;
    total.appendChild(chip);
  }
  if (totals.length === 0) total.textContent = t("shop.gearNoBonus");
  summary.append(heading, total);
  return summary;
}

function renderGearCard(ach, { slot, locale, owned, equipped, onEquip }) {
  const trophy = ach.trophy;
  const name = localizedField(trophy, "name", locale);
  const card = document.createElement("article");
  card.style.cssText = `display:flex; align-items:center; gap:7px; padding:6px 8px; border-radius:8px; border:1px solid ${equipped ? "#d97706" : owned ? "#1d522b" : "#c8b792"}; background:${equipped ? "#fef3c7" : owned ? "#ecfdf5" : "#f8f4ea"};`;

  const icon = document.createElement("img");
  icon.src = trophy.icon;
  icon.alt = "";
  icon.className = "pixel-canvas";
  icon.loading = "lazy";
  icon.width = owned ? 36 : 26;
  icon.height = icon.width;
  icon.style.cssText = `flex-shrink:0; object-fit:contain; ${owned ? "" : "filter:grayscale(1) opacity(0.55);"}`;
  card.appendChild(icon);

  const body = document.createElement("div");
  body.style.cssText = "min-width:0; flex:1;";
  const title = document.createElement("h4");
  title.style.cssText = `margin:0; font-size:12px; color:${owned ? "#1d522b" : "#675944"};`;
  title.textContent = name;
  const details = document.createElement("div");
  details.style.cssText = `font-size:11px; color:${owned ? "#1f2937" : "#675944"};`;
  details.textContent = owned
    ? localizedField(trophy, "desc", locale)
    : `🔒 ${localizedField(ach, "cond", locale)}`;
  body.append(title, details);
  card.appendChild(body);

  if (owned) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = equipped ? "" : "primary";
    button.style.cssText = "min-height:32px; padding:4px 8px; font-size:11px; flex-shrink:0; white-space:nowrap;";
    if (equipped) {
      button.style.cssText += "background:#e2d5b5 !important; color:#6e5a44 !important; border-color:#9c8669 !important; box-shadow:none;";
    }
    button.dataset.gearId = trophy.id;
    button.textContent = t(equipped ? "shop.gearEquippedButton" : "shop.gearEquipButton");
    button.setAttribute("aria-label", equipped
      ? t("shop.gearUnequipLabel", { name })
      : `${button.textContent} · ${name}`);
    if (equipped) button.title = t("shop.gearUnequip");
    button.addEventListener("click", () => onEquip(slot, equipped ? null : trophy.id, trophy.id));
    card.appendChild(button);
  }
  return card;
}

function renderGearTab() {
  const panel = document.createElement("section");
  panel.className = "panel rebirth-gear-tab";
  panel.style.cssText = "padding:10px; min-width:0;";

  const locale = getLocale();
  const meta = state.regression;
  const ownedIds = new Set(meta?.trophyGear ?? []);
  const equipped = new Map(getActiveTrophyGearList(state.player, meta)
    .map((trophy) => [getGearSlot(trophy), trophy]));
  panel.appendChild(renderGearSummary(equipped, getTrophyGearBonuses(meta), locale));

  const onEquip = (slot, id, focusId) => {
    if (!setEquippedGear(slot, id).ok) {
      pushToast(t("shop.gearSaveFailed"), "warn");
      return;
    }
    const updated = renderGearTab();
    panel.replaceWith(updated);
    updated.querySelector(`button[data-gear-id="${focusId}"]`)?.focus({ preventScroll: true });
  };

  for (const slot of GEAR_SLOTS) {
    const section = document.createElement("section");
    section.style.marginTop = "10px";
    const heading = document.createElement("h3");
    heading.style.cssText = "margin:0 0 5px; font-size:13px;";
    heading.textContent = GEAR_SLOT_LABELS[slot][locale];
    section.appendChild(heading);

    const grid = document.createElement("div");
    grid.style.cssText = "display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr)); gap:5px;";
    const items = META_ACHIEVEMENTS.filter((ach) => getGearSlot(ach.trophy) === slot);
    items.sort((a, b) => Number(ownedIds.has(b.trophy.id)) - Number(ownedIds.has(a.trophy.id)));
    for (const ach of items) {
      grid.appendChild(renderGearCard(ach, {
        slot, locale, onEquip,
        owned: ownedIds.has(ach.trophy.id),
        equipped: equipped.get(slot)?.id === ach.trophy.id,
      }));
    }
    section.appendChild(grid);
    panel.appendChild(section);
  }
  return panel;
}

// ── stage cap 탭 ──────────────────────────────────────────────────
function renderCapTab() {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px";

  const m = state.regression;

  const desc = document.createElement("div");
  desc.className = "muted small";
  desc.style.cssText = "font-size:11px; margin-bottom:8px; line-height:1.4;";
  desc.textContent = t("shop.capDesc");
  panel.appendChild(desc);

  const statCaps = m.permanentPurchases.statCaps ?? {};
  const groups = [
    { label: t("shop.capGroupBatter"),  stats: ["contact", "power", "eye", "speed", "defense"] },
    { label: t("shop.capGroupPitcher"), stats: ["velocity", "control", "breaking", "stamina", "mental"] },
  ];
  for (const g of groups) {
    const header = document.createElement("div");
    header.style.cssText = "font-weight:700; font-size:12px; color:var(--accent-2); margin:8px 0 4px;";
    header.textContent = g.label;
    panel.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "shop-items-grid";
    for (const stat of g.stats) {
      const owned = statCaps[stat] ?? 0;
      const bonus = owned * STAT_CAP_STEP;
      const cost = statCapCost(owned);
      const canBuy = m.balance >= cost;
      grid.appendChild(makeShopCard({
        title: t("shop.capStatTitle", { stat: t("stat." + stat), step: STAT_CAP_STEP }),
        desc: t("shop.capStatOwned", { bonus, count: owned }),
        cost,
        state: canBuy ? "buyable" : "insufficient",
        onClick: () => {
          const r = purchasePermanent("capBoost", { stat });
          if (r.ok) renderShop(document.getElementById("view-root"), routeRef);
        },
      }));
    }
    panel.appendChild(grid);
  }
  return panel;
}

// ── 시작 능력치 탭 ───────────────────────────────────────────────
function renderStartTab() {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px";

  const m = state.regression;

  const desc = document.createElement("div");
  desc.className = "muted small";
  desc.style.cssText = "font-size:11px; margin-bottom:8px; line-height:1.4;";
  desc.textContent = t("shop.startDesc");
  panel.appendChild(desc);

  const grid = document.createElement("div");
  grid.className = "shop-items-grid";
  for (const key of Object.keys(STARTING_STAT_PRESETS)) {
    const preset = STARTING_STAT_PRESETS[key];
    const isSelected = m.loadout.startingStat === key;
    const canBuy = !isSelected && m.balance >= preset.cost;
    grid.appendChild(makeShopCard({
      title: t("shop.start." + key),
      desc: t("shop.startDescOf." + key),
      cost: preset.cost,
      state: isSelected ? "equipped" : (canBuy ? "buyable" : "insufficient"),
      onClick: () => {
        if (isSelected) {
          setStartingStat(null);
        } else {
          if (!spendBalance(preset.cost)) return;
          setStartingStat(key);
        }
        renderShop(document.getElementById("view-root"), routeRef);
      },
    }));
  }
  panel.appendChild(grid);
  return panel;
}

// ── 특성 탭 ───────────────────────────────────────────────────────
function renderTraitTab() {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px";

  const m = state.regression;

  const desc = document.createElement("div");
  desc.className = "muted small";
  desc.style.cssText = "font-size:11px; margin-bottom:8px; line-height:1.4;";
  desc.textContent = t("shop.traitDesc", { equipped: m.loadout.traits.length });
  panel.appendChild(desc);

  const grid = document.createElement("div");
  grid.className = "shop-items-grid";
  for (const key of Object.keys(TRAITS)) {
    const tr = TRAITS[key];
    const owned = m.permanentPurchases.ownedTraits.includes(key);
    const equipped = m.loadout.traits.includes(key);
    const unlocked = isTraitUnlocked(key, m.unlockedItems);
    const capacity = m.loadout.traits.length < 3;
    const canBuy = !owned && unlocked && m.balance >= tr.cost;

    // state 흐름:
    //   미해금         → lockedAchievement
    //   장착 중        → equipped (클릭 시 해제)
    //   소유 + 미장착  → equippable (capacity OK 면 무료 장착) / full (capacity 0)
    //   미소유 + 해금  → buyable (클릭 시 구매+장착) / insufficient (잔액 부족)
    let cardState;
    if (!unlocked) cardState = "lockedAchievement";
    else if (equipped) cardState = "equipped";
    else if (owned) cardState = capacity ? "equippable" : "full";
    else if (canBuy) cardState = "buyable";
    else cardState = "insufficient";

    grid.appendChild(makeShopCard({
      title: localizeShopTextKo(t("trait." + key + ".name")),
      desc: localizeShopTextKo(t("trait." + key + ".desc") + (unlocked ? "" : " · " + t("shop.unlockReq", { req: t("unlock." + tr.unlock) }))),
      cost: tr.cost,
      state: cardState,
      onClick: () => {
        if (equipped) {
          // 무료 해제
          const next = m.loadout.traits.filter(k => k !== key);
          setTraits(next);
        } else if (owned) {
          // 무료 장착
          if (!capacity) return;
          setTraits([...m.loadout.traits, key]);
        } else {
          // 구매 + 장착
          const r = purchaseTrait(key);
          if (!r.ok) return;
          if (capacity) setTraits([...m.loadout.traits, key]);
        }
        renderShop(document.getElementById("view-root"), routeRef);
      },
    }));
  }
  panel.appendChild(grid);
  scheduleShopKoCleanup();
  return panel;
}

function localizeShopTextKo(str) {
  if (typeof str !== "string" || getLocale() !== "ko") return str;
  return str
    .replace(/\bsevere\s*부상/gi, "중증 부상")
    .replace(/\bsevere\b/gi, "중증")
    .replace(/\bstat\s*cap\b/gi, "능력치 상한")
    .replace(/\bcap\b/gi, "상한")
    .replace(/\bboost\s*가\b/gi, "성장 배율이")
    .replace(/\bboost\b/gi, "성장 배율")
    .replace(/\btier\b/gi, "단계")
    .replace(/\bstage\b/gi, "무대");
}

let shopKoObserverInstalled = false;
function scheduleShopKoCleanup() {
  if (typeof document === "undefined") return;
  const sweep = () => {
    if (getLocale() !== "ko") return;
    const root = document.getElementById("view-root");
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const raw = node.nodeValue;
      if (raw && /\b(?:boost|cap|severe|tier|stage)\b/i.test(raw)) {
        const fixed = localizeShopTextKo(raw);
        if (fixed !== raw) node.nodeValue = fixed;
      }
    }
  };
  queueMicrotask(sweep);
  if (!shopKoObserverInstalled && typeof MutationObserver !== "undefined") {
    shopKoObserverInstalled = true;
    const host = document.getElementById("view-root") || document.body;
    if (host) {
      new MutationObserver(() => sweep()).observe(host, { childList: true, subtree: true });
    }
  }
}
if (typeof document !== "undefined") scheduleShopKoCleanup();

// ── 유물 탭 ───────────────────────────────────────────────────────
function renderRelicTab() {
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.style.padding = "10px";

  const m = state.regression;
  const isKo = getLocale() === "ko";

  const desc = document.createElement("div");
  desc.className = "muted small";
  desc.style.cssText = "font-size:11px; margin-bottom:8px; line-height:1.4;";
  desc.textContent = localizeShopTextKo(t("shop.relicDesc", { equipped: m.loadout.relics.length }));
  panel.appendChild(desc);

  const grid = document.createElement("div");
  grid.className = "shop-items-grid";
  for (const key of Object.keys(RELICS)) {
    const lvl = m.permanentPurchases.relicLevels?.[key] ?? 0;
    const owned = lvl >= 1;
    const equipped = m.loadout.relics.includes(key);
    const capacity = m.loadout.relics.length < 2;
    const cost = relicCost(key, lvl);            // 다음 레벨 구매/강화 비용
    const canBuy = m.balance >= cost;
    const curStr = owned ? fmtRelicVal(key, relicEffectValue(key, lvl)) : null;
    const nextStr = fmtRelicVal(key, relicEffectValue(key, lvl + 1));

    // 효과 안내 — Lv.N+1 오표기 없이 명확히 Lv.N → Lv.N+1 로 표기
    const effLine = owned
      ? (isKo ? `현재 Lv.${lvl} (${curStr}) → Lv.${lvl + 1} (${nextStr})` : `Lv.${lvl} (${curStr}) → Lv.${lvl + 1} (${nextStr})`)
      : localizeShopTextKo(t("shop.relicLevelBuy", { next: nextStr }));

    let cardState;
    if (owned) {
      if (equipped) cardState = "equipped";
      else cardState = capacity ? "equippable" : "full";
    } else {
      cardState = canBuy ? "buyable" : "insufficient";
    }

    const cell = document.createElement("div");
    cell.className = "shop-relic-cell";

    const mainCard = makeShopCard({
      title: localizeShopTextKo(t("relic." + key + ".name")) + (owned ? ` Lv.${lvl}` : ""),
      desc: localizeShopTextKo(t("relic." + key + ".desc")) + " · " + effLine,
      cost,
      state: cardState,
      onClick: () => {
        if (owned) {
          // 특성 탭과 동일하게 보유 유물 카드 본체 클릭 시 0 RP 장착/해제 토글
          if (equipped) {
            setRelics(m.loadout.relics.filter(k => k !== key));
          } else if (capacity) {
            setRelics([...m.loadout.relics, key]);
          } else {
            return;
          }
        } else {
          // 미보유 시 본체 클릭은 최초 구매 (+ 빈 슬롯 자동 장착)
          const r = purchaseRelic(key);
          if (!r.ok) return;
        }
        renderShop(document.getElementById("view-root"), routeRef);
      },
    });
    cell.appendChild(mainCard);

    // 보유 유물의 레벨 강화는 별도 명시적 버튼으로 분리 (오클릭 RP 차감 방지)
    if (owned) {
      const upgBtn = document.createElement("button");
      upgBtn.type = "button";
      upgBtn.style.cssText = "width:100%; margin:-2px 0 4px; padding:6px 8px; font-size:11px; font-weight:800;";
      upgBtn.className = canBuy ? "primary" : "";
      upgBtn.disabled = !canBuy;
      upgBtn.textContent = isKo
        ? `[강화 -${cost} RP] Lv.${lvl} → Lv.${lvl + 1}`
        : `[Upgrade -${cost} RP] Lv.${lvl} → Lv.${lvl + 1}`;
      upgBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const r = purchaseRelic(key);
        if (!r.ok) return;
        renderShop(document.getElementById("view-root"), routeRef);
      });
      cell.appendChild(upgBtn);
    }
    grid.appendChild(cell);
  }
  panel.appendChild(grid);
  scheduleShopKoCleanup();
  return panel;
}

// 유물 효과값 표시 형식 — multiplier ×N / flatAddPct +N% / boost +N.
function fmtRelicVal(key, v) {
  const prop = RELICS[key]?.effect?.prop ?? "multiplier";
  if (prop === "flatAddPct") return `+${v}%`;
  if (prop === "boost")      return `+${v}`;
  return `×${v}`;
}

// ── 카드 컴포넌트 ────────────────────────────────────────────────
// state: "buyable" | "owned" | "equipped" | "equippable" | "insufficient" | "locked" | "lockedAchievement" | "full"
function pickCareerShopIconKey(item) {
  const id = String(item?.id || "");
  if (item?.category === "gear") {
    if (id.includes("bat")) return "drill_batting";
    if (id.includes("glove")) return "drill_fielding";
    if (id.includes("spike")) return "drill_running";
    return "shop_custom_gear";
  }
  if (item?.category === "staff") return "shop_coach_whistle";
  if (item?.category === "lifestyle") return "trait_badge_gold";
  if (item?.category === "philanthropy") return "honor_retired_plaque";
  return "shop_custom_gear";
}

function defaultRebirthTabIconKey() {
  if (activeTab === "talent") return "trait_badge_gold";
  if (activeTab === "cap") return "drill_weight";
  if (activeTab === "start") return "drill_batting";
  if (activeTab === "trait") return "trait_badge_purple";
  return "honor_retired_plaque";
}

function makeShopCard({ title, desc, cost, rawCostLabel = false, iconKey = null, state: cardState, actionSlot = null, onClick }) {
  const card = document.createElement(actionSlot ? "div" : "button");
  if (!actionSlot) card.type = "button";
  else card.setAttribute("role", "group");
  card.className = "shop-item-card";

  const isDisabled = cardState === "locked" || cardState === "lockedAchievement" || cardState === "insufficient" || cardState === "full" || cardState === "owned";
  const highlighted = cardState === "owned" || cardState === "equipped" || cardState === "equippable";
  const borderCol = highlighted ? "#d97706" : "#4a3321";
  const bgCol = highlighted ? "#fffbeb" : (isDisabled ? "#efe4c8" : "#fff9ea");

  card.style.cssText = `
    display:block; width:100%; padding:10px; margin-bottom:6px;
    background:${bgCol} !important; border:2px solid ${borderCol} !important; border-radius:8px;
    text-align:left; color:#2f1f14 !important; font-family:inherit;
    cursor:${isDisabled && !actionSlot ? "not-allowed" : "pointer"}; opacity:1 !important;
  `;
  if (!actionSlot) card.disabled = isDisabled;

  const row = document.createElement("div");
  row.style.cssText = "display:flex; justify-content:space-between; align-items:flex-start; gap:8px;";

  const ico = document.createElement("img");
  ico.className = "pixel-canvas shop-card-icon";
  ico.width = 24;
  ico.height = 24;
  ico.alt = "";
  ico.src = getIconAsset(iconKey || defaultRebirthTabIconKey());
  ico.style.cssText = "width:24px; height:24px; object-fit:contain; flex-shrink:0; margin-top:1px;";
  row.appendChild(ico);

  const left = document.createElement("div");
  left.style.cssText = "flex:1; min-width:0;";
  const titleEl = document.createElement("div");
  titleEl.className = "shop-card-title";
  titleEl.style.cssText = "font-weight:800; font-size:13px; margin-bottom:2px; color:#1e3a5f;";
  titleEl.textContent = title;
  left.appendChild(titleEl);
  if (desc) {
    const descEl = document.createElement("div");
    descEl.style.cssText = "font-size:11px; color:#523c27; line-height:1.4; font-weight:600;";
    descEl.textContent = desc;
    left.appendChild(descEl);
  }
  row.appendChild(left);

  const right = document.createElement("div");
  right.style.cssText = "text-align:right; min-width:68px; font-size:11.5px; font-weight:800; flex-shrink:0;";
  const formattedCost = rawCostLabel ? String(cost) : t("shop.cost", { cost });
  const statusLabel = {
    buyable: formattedCost,
    owned:   t("shop.owned"),
    equipped: t("shop.equipped"),
    equippable: t("shop.equippable"),
    insufficient: formattedCost,
    locked:  t("shop.lockedTier"),
    lockedAchievement: t("shop.lockedAchievement"),
    full:    t("shop.full"),
  }[cardState] ?? "";
  const statusColor = {
    buyable: "#14532d",
    owned: "#b45309",
    equipped: "#b45309",
    equippable: "#1e3a5f",
    insufficient: "#b91c1c",
    locked: "#6e5a44",
    lockedAchievement: "#6e5a44",
    full: "#6e5a44",
  }[cardState] ?? "#6e5a44";
  right.style.color = statusColor;
  right.textContent = statusLabel;
  if (actionSlot) {
    const rightCol = document.createElement("div");
    rightCol.style.cssText = "display:flex; flex-direction:column; align-items:flex-end; gap:4px; flex-shrink:0;";
    rightCol.appendChild(right);
    rightCol.appendChild(actionSlot);
    row.appendChild(rightCol);
  } else {
    row.appendChild(right);
  }

  card.appendChild(row);

  if (onClick && !isDisabled) {
    card.addEventListener("click", onClick);
  }
  return card;
}
