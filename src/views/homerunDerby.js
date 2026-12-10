// 3-Strike / 4-Ball Shrinking-Circle Pitch & Bat Duel Minigame (Landscape 2-Column)

import { t, getLocale } from "../i18n/index.js";
import { state } from "../state.js";
import { getClubById, opponentUniformColors } from "../data/teams.js";
import { getMasterDb } from "../data/dataLoader.js";
import { sfx } from "../assets/audio.js";
import { showRewardedAd } from "../systems/ads.js";
import { createPOVScene } from "../render/finalAnim.js";

const PITCH_CHOICES = ["fastball", "slider", "curve", "changeup"];
const BAT_HIGH_KEY = "homerunderby_highscore";
const PIT_HIGH_KEY = "pitchduel_highscore";

let activeRunToken = 0;
let activeScene = null;
let selectedMode = "bat"; // "bat" | "pit"

function readHighScore(mode) {
  try {
    const key = mode === "pit" ? PIT_HIGH_KEY : BAT_HIGH_KEY;
    return parseInt(localStorage.getItem(key) || "0", 10) || 0;
  } catch (_) {
    return 0;
  }
}

function writeHighScore(mode, score) {
  try {
    const key = mode === "pit" ? PIT_HIGH_KEY : BAT_HIGH_KEY;
    localStorage.setItem(key, String(score));
  } catch (_) {}
}

function makeButton(text, cls = "", onClick = null) {
  const b = document.createElement("button");
  b.type = "button";
  if (cls) b.className = cls;
  b.textContent = text;
  if (onClick) b.addEventListener("click", onClick);
  return b;
}

function cleanupActive() {
  activeRunToken++;
  if (activeScene) {
    activeScene.destroy();
    activeScene = null;
  }
}

function renderDiamondIndicator(bases) {
  const wrap = document.createElement("div");
  wrap.className = "minigame-diamond";
  wrap.setAttribute("role", "img");
  const on = (i) => (bases[i] ? "on" : "");
  const label = ["1B", "2B", "3B"].filter((_, i) => bases[i]).join(" ") || "-";
  wrap.setAttribute("aria-label", `Runners: ${label}`);
  // Mini infield: base paths, three bases (lit when occupied) and home plate.
  wrap.innerHTML = `
    <svg viewBox="0 -3 44 44" width="44" height="44" aria-hidden="true">
      <path class="mg-infield" d="M22 35 L38 19 L22 4 L6 19 Z" />
      <rect class="mg-base b1 ${on(0)}" x="33" y="14" width="10" height="10" transform="rotate(45 38 19)" />
      <rect class="mg-base b2 ${on(1)}" x="17" y="-1" width="10" height="10" transform="rotate(45 22 4)" />
      <rect class="mg-base b3 ${on(2)}" x="1" y="14" width="10" height="10" transform="rotate(45 6 19)" />
      <path class="mg-home" d="M18 33 h8 v3 l-4 3 l-4 -3 Z" />
    </svg>
  `;
  return wrap;
}

export function advanceBases(bases, stepCount, isWalk = false) {
  const next = [...bases];
  let scored = 0;

  if (isWalk) {
    if (next[0] && next[1] && next[2]) scored++;
    if (next[0] && next[1]) next[2] = true;
    if (next[0]) next[1] = true;
    next[0] = true;
    return { bases: next, scored };
  }

  for (let s = 0; s < stepCount; s++) {
    if (next[2]) scored++;
    next[2] = next[1];
    next[1] = next[0];
    next[0] = s === 0;
  }
  return { bases: next, scored };
}

export function renderHomerunDerby(root, route) {
  cleanupActive();
  root.innerHTML = "";
  const isKo = getLocale() === "ko";

  const lobby = document.createElement("section");
  lobby.id = "minigame-lobby";
  lobby.className = "panel minigame-lobby";

  const leftCol = document.createElement("div");
  leftCol.className = "stack minigame-lobby-info";
  leftCol.style.gap = "8px";

  const title = document.createElement("h2");
  title.style.cssText = "margin:0; font-size:17px; color:var(--accent);";
  title.textContent = t("homerunDerby.title");
  leftCol.appendChild(title);

  const tagline = document.createElement("p");
  tagline.className = "small";
  tagline.style.cssText = "margin:0; line-height:1.45; color:var(--text);";
  tagline.textContent = t("homerunDerby.tagline");
  leftCol.appendChild(tagline);

  const modeRow = document.createElement("div");
  modeRow.className = "minigame-mode-row";

  const batBtn = makeButton(t("homerunDerby.modeBatter"), selectedMode === "bat" ? "primary" : "", () => {
    selectedMode = "bat";
    sfx("click");
    batBtn.classList.add("primary");
    pitBtn.classList.remove("primary");
    refreshLobbyStats();
  });
  batBtn.id = "minigame-mode-bat";

  const pitBtn = makeButton(t("homerunDerby.modePitcher"), selectedMode === "pit" ? "primary" : "", () => {
    selectedMode = "pit";
    sfx("click");
    pitBtn.classList.add("primary");
    batBtn.classList.remove("primary");
    refreshLobbyStats();
  });
  pitBtn.id = "minigame-mode-pit";

  modeRow.appendChild(batBtn);
  modeRow.appendChild(pitBtn);
  leftCol.appendChild(modeRow);

  const ruleBox = document.createElement("div");
  ruleBox.className = "small muted minigame-rule-box";
  leftCol.appendChild(ruleBox);

  const rightCol = document.createElement("div");
  rightCol.className = "stack minigame-lobby-actions";
  rightCol.style.gap = "8px";

  const recordBanner = document.createElement("div");
  recordBanner.className = "minigame-record-box";
  rightCol.appendChild(recordBanner);

  const startBtn = makeButton(t("homerunDerby.startBtn"), "primary", () => {
    sfx("good");
    startDuelGame(root, route, selectedMode, false);
  });
  startBtn.id = "minigame-start-btn";
  startBtn.style.cssText = "padding:11px 14px; font-size:15px; font-weight:800;";
  rightCol.appendChild(startBtn);

  const backBtn = makeButton(t("homerunDerby.backToMenu"), "", () => {
    cleanupActive();
    sfx("click");
    if (route) route("start");
  });
  backBtn.id = "minigame-back-btn";
  backBtn.style.cssText = "padding:9px 12px; font-size:13px;";
  rightCol.appendChild(backBtn);

  function refreshLobbyStats() {
    const hs = readHighScore(selectedMode);
    recordBanner.textContent = t("homerunDerby.highScore", { score: hs });
    if (selectedMode === "bat") {
      ruleBox.textContent = isKo
        ? "• 3진(스트라이크) 아웃 / 4볼(볼넷) 출루 / 3아웃 종료\n• 동그라미가 가장 작을 때 스윙하면 장타·홈런! 유인구 볼은 지켜보세요."
        : "• Real 3-Strike / 4-Ball count, 3-out inning survival\n• Tap SWING when the ring is smallest! Take pitches outside the zone for walks.";
    } else {
      ruleBox.textContent = isKo
        ? "• 구종·코스 선택 후 동그라미가 가장 작을 때 투구 릴리스!\n• 3진 삼진으로 아웃을 잡고 3실점 허용 전까지 점수를 쌓으세요."
        : "• Pick pitch & target, then tap PITCH when the ring hits minimum size!\n• Rack up 3S strikeouts before allowing 3 runs.";
    }
  }
  refreshLobbyStats();

  lobby.appendChild(leftCol);
  lobby.appendChild(rightCol);
  root.appendChild(lobby);
}

function startDuelGame(root, route, mode, isRevive = false, prevState = null) {
  cleanupActive();
  const runToken = ++activeRunToken;
  root.innerHTML = "";
  const isKo = getLocale() === "ko";

  const st = isRevive && prevState
    ? {
        ...prevState,
        outs: mode === "bat" ? 0 : prevState.outs,
        runsAllowed: mode === "pit" ? Math.max(0, prevState.runsAllowed - 2) : prevState.runsAllowed,
        bases: [false, false, false],
        balls: 0,
        strikes: 0,
        reviveUsed: true,
      }
    : {
        mode,
        score: 0,
        outs: 0,
        runsScored: 0,
        runsAllowed: 0,
        hits: 0,
        homeRuns: 0,
        strikeouts: 0,
        walks: 0,
        combo: 0,
        balls: 0,
        strikes: 0,
        bases: [false, false, false],
        pitchChoice: "fastball",
        intentChoice: "zone",
        reviveUsed: false,
        highScore: readHighScore(mode),
      };

  if (!isRevive && mode === "bat") {
    const palettes = (state.league?.teams ?? [])
      .map(team => opponentUniformColors(team) ?? opponentUniformColors(getClubById(team?.clubId)))
      .filter(Boolean);
    // No career yet (started from the title screen): pick from every known club.
    if (!palettes.length) {
      for (const club of getMasterDb()?.clubs?.byId?.values?.() ?? []) {
        const pal = opponentUniformColors(club);
        if (pal) palettes.push(pal);
      }
    }
    st.opponentColors = palettes.length ? palettes[Math.floor(Math.random() * palettes.length)] : null;
  }

  const arena = document.createElement("section");
  arena.id = "minigame-arena";
  arena.className = "panel minigame-grid";

  const stageCol = document.createElement("div");
  stageCol.className = "minigame-stage-col";

  const povHost = document.createElement("div");
  povHost.className = "minigame-pov-host";
  const scene = createPOVScene(mode, {
    opponentColors: st.opponentColors,
    showOuts: true,
    showInlineControls: false,
    stageStyle: "position:relative; width:100%; max-width:390px; height:215px; margin:0 auto; border-radius:8px; overflow:hidden; border:2px solid #4a3321; background:linear-gradient(180deg,#142030 0%,#1a2a3d 70%,#0e1116 100%); box-shadow:0 4px 12px rgba(0,0,0,0.45); user-select:none; touch-action:manipulation;",
  });
  activeScene = scene;
  povHost.appendChild(scene.el);
  stageCol.appendChild(povHost);

  const baseStatusRow = document.createElement("div");
  baseStatusRow.className = "minigame-base-strip";
  const hintLine = document.createElement("div");
  hintLine.className = "small muted minigame-hint";
  hintLine.textContent = mode === "bat" ? t("homerunDerby.ringHintBat") : t("homerunDerby.ringHintPit");
  let diamondNode = renderDiamondIndicator(st.bases);
  baseStatusRow.appendChild(diamondNode);
  baseStatusRow.appendChild(hintLine);
  stageCol.appendChild(baseStatusRow);

  const ctrlCol = document.createElement("div");
  ctrlCol.className = "minigame-ctrl-col stack";
  ctrlCol.style.gap = "6px";

  const headStrip = document.createElement("div");
  headStrip.className = "minigame-hud-strip";
  const scoreBadge = document.createElement("div");
  scoreBadge.id = "minigame-score";
  scoreBadge.className = "minigame-hud-val";
  const lifeBadge = document.createElement("div");
  lifeBadge.id = "minigame-life";
  lifeBadge.className = "minigame-hud-val warn";
  const exitTopBtn = makeButton("←", "", () => {
    cleanupActive();
    sfx("click");
    renderHomerunDerby(root, route);
  });
  exitTopBtn.style.cssText = "padding:4px 10px; font-size:12px;";
  headStrip.appendChild(scoreBadge);
  headStrip.appendChild(lifeBadge);
  headStrip.appendChild(exitTopBtn);
  ctrlCol.appendChild(headStrip);

  const statsStrip = document.createElement("div");
  statsStrip.id = "minigame-summary-line";
  statsStrip.className = "small muted";
  statsStrip.style.cssText = "font-size:11px; line-height:1.3;";
  ctrlCol.appendChild(statsStrip);

  const logBadge = document.createElement("div");
  logBadge.id = "minigame-last-call";
  logBadge.className = "minigame-call-log";
  logBadge.textContent = isKo ? "투구 대기 중…" : "Ready for pitch…";
  ctrlCol.appendChild(logBadge);

  if (mode === "pit") {
    const pitchGroup = document.createElement("div");
    pitchGroup.className = "minigame-pill-grid";
    for (const pk of PITCH_CHOICES) {
      const pb = makeButton(t("pitch." + pk), st.pitchChoice === pk ? "primary" : "", () => {
        st.pitchChoice = pk;
        scene.setPitchChoice(pk);
        sfx("click");
        for (const el of pitchGroup.children) el.classList.toggle("primary", el === pb);
      });
      pb.dataset.pitchChoice = pk;
      pitchGroup.appendChild(pb);
    }
    ctrlCol.appendChild(pitchGroup);

    const intentRow = document.createElement("div");
    intentRow.className = "minigame-intent-row";
    const zoneBtn = makeButton(t("homerunDerby.intentZone"), st.intentChoice === "zone" ? "primary" : "", () => {
      st.intentChoice = "zone";
      scene.setIntentChoice("zone");
      sfx("click");
      zoneBtn.classList.add("primary");
      chaseBtn.classList.remove("primary");
    });
    zoneBtn.dataset.intentChoice = "zone";
    const chaseBtn = makeButton(t("homerunDerby.intentChase"), st.intentChoice === "chase" ? "primary" : "", () => {
      st.intentChoice = "chase";
      scene.setIntentChoice("chase");
      sfx("click");
      chaseBtn.classList.add("primary");
      zoneBtn.classList.remove("primary");
    });
    chaseBtn.dataset.intentChoice = "chase";
    intentRow.appendChild(zoneBtn);
    intentRow.appendChild(chaseBtn);
    ctrlCol.appendChild(intentRow);
  }

  const actGroup = document.createElement("div");
  actGroup.className = "minigame-action-stack";

  const actionBtn = makeButton(
    mode === "bat" ? t("homerunDerby.swingBtn") : t("homerunDerby.pitchBtn"),
    "primary",
    () => { scene.triggerPrimaryAction(); }
  );
  actionBtn.id = "minigame-action-btn";
  actionBtn.className = "primary minigame-big-btn";
  actGroup.appendChild(actionBtn);

  if (mode === "bat") {
    const takeBtn = makeButton(t("homerunDerby.takeBtn"), "", () => {
      scene.triggerTakeAction();
    });
    takeBtn.id = "minigame-take-btn";
    takeBtn.className = "minigame-sec-btn";
    actGroup.appendChild(takeBtn);
  }
  ctrlCol.appendChild(actGroup);

  arena.appendChild(stageCol);
  arena.appendChild(ctrlCol);
  root.appendChild(arena);

  function refreshHud() {
    scoreBadge.textContent = t("homerunDerby.score", { score: st.score });
    lifeBadge.textContent = mode === "bat"
      ? t("homerunDerby.outs", { outs: st.outs })
      : t("homerunDerby.runsAllowed", { runs: st.runsAllowed });

    if (mode === "bat") {
      statsStrip.textContent = isKo
        ? `득점 ${st.runsScored} · 안타 ${st.hits} · 홈런 ${st.homeRuns} · 볼넷 ${st.walks}${st.combo > 1 ? ` · ${st.combo}연속!` : ""}`
        : `Runs ${st.runsScored} · Hits ${st.hits} · HR ${st.homeRuns} · BB ${st.walks}${st.combo > 1 ? ` · ${st.combo}x Combo` : ""}`;
    } else {
      statsStrip.textContent = isKo
        ? `아웃 ${st.outs} · 탈삼진 ${st.strikeouts} · 콤보 ${st.combo}`
        : `Outs ${st.outs} · Strikeouts ${st.strikeouts} · Streak ${st.combo}`;
    }

    const nextDiamond = renderDiamondIndicator(st.bases);
    baseStatusRow.replaceChild(nextDiamond, diamondNode);
    diamondNode = nextDiamond;
    scene.setCount({ balls: st.balls, strikes: st.strikes, outs: st.outs % 3 });
  }

  function applyBatterOutcome(res) {
    st.balls = res.balls;
    st.strikes = res.strikes;

    if (!res.paOutcome) {
      if (res.callType === "BALL") {
        st.score += 25;
      }
      logBadge.textContent = `${t("pitch." + res.pitchType)} ${res.kmh}km → ${t(res.labelKey)} (${st.balls}B-${st.strikes}S)`;
      return false;
    }

    // PA finished: reset count for next batter
    st.balls = 0;
    st.strikes = 0;

    if (res.paOutcome === "BB") {
      st.walks++;
      st.combo++;
      const adv = advanceBases(st.bases, 1, true);
      st.bases = adv.bases;
      st.runsScored += adv.scored;
      st.score += 150 + adv.scored * 200;
    } else if (res.paOutcome === "1B" || res.paOutcome === "2B" || res.paOutcome === "3B" || res.paOutcome === "HR") {
      st.hits++;
      st.combo++;
      if (res.paOutcome === "HR") st.homeRuns++;
      const step = res.paOutcome === "HR" ? 4 : res.paOutcome === "3B" ? 3 : res.paOutcome === "2B" ? 2 : 1;
      const adv = advanceBases(st.bases, step, false);
      st.bases = adv.bases;
      st.runsScored += adv.scored;
      const basePts = res.paOutcome === "HR" ? 1000 : res.paOutcome === "3B" ? 600 : res.paOutcome === "2B" ? 400 : 250;
      st.score += basePts + adv.scored * 250 + Math.min(300, st.combo * 40);
    } else {
      st.outs++;
      st.combo = 0;
    }

    logBadge.textContent = `${t("pitch." + res.pitchType)} ${res.kmh}km → ${t(res.labelKey)}`;
    return st.outs >= 3;
  }

  function applyPitcherOutcome(res) {
    st.balls = res.balls;
    st.strikes = res.strikes;

    if (!res.paOutcome) {
      if (res.callType === "STRIKE") st.score += 30;
      logBadge.textContent = `${t("pitch." + res.pitchType)} → ${t(res.labelKey)} (${st.balls}B-${st.strikes}S)`;
      return false;
    }

    st.balls = 0;
    st.strikes = 0;

    if (res.paOutcome === "K" || res.paOutcome === "OUT") {
      st.outs++;
      st.combo++;
      if (res.paOutcome === "K") st.strikeouts++;
      st.score += (res.paOutcome === "K" ? 500 : 300) + Math.min(250, st.combo * 40);
      if (st.outs % 3 === 0) {
        st.bases = [false, false, false];
        st.score += 400;
      }
    } else if (res.paOutcome === "BB") {
      st.combo = 0;
      const adv = advanceBases(st.bases, 1, true);
      st.bases = adv.bases;
      st.runsAllowed += adv.scored;
    } else {
      st.combo = 0;
      const step = res.paOutcome === "HR" ? 4 : res.paOutcome === "3B" ? 3 : res.paOutcome === "2B" ? 2 : 1;
      const adv = advanceBases(st.bases, step, false);
      st.bases = adv.bases;
      st.runsAllowed += adv.scored;
    }

    logBadge.textContent = `${t("pitch." + res.pitchType)} → ${t(res.labelKey)}`;
    return st.runsAllowed >= 3;
  }

  async function loop() {
    refreshHud();
    while (runToken === activeRunToken && root.isConnected) {
      const res = await scene.playSinglePitchInteractive({
        balls: st.balls,
        strikes: st.strikes,
        outs: st.outs % 3,
        pitchChoice: st.pitchChoice,
        intent: st.intentChoice,
        showInlineControls: false,
      });
      if (res.cancelled || runToken !== activeRunToken || !root.isConnected) return;

      const isOver = mode === "bat" ? applyBatterOutcome(res) : applyPitcherOutcome(res);
      refreshHud();
      if (isOver) {
        setTimeout(() => {
          if (runToken === activeRunToken && root.isConnected) {
            renderDuelGameOver(root, route, st);
          }
        }, 500);
        return;
      }
      await new Promise((r) => setTimeout(r, 320));
    }
  }

  loop();
}

function renderDuelGameOver(root, route, st) {
  cleanupActive();
  root.innerHTML = "";
  const isKo = getLocale() === "ko";
  const isNewRecord = st.score > st.highScore;
  if (isNewRecord) {
    st.highScore = st.score;
    writeHighScore(st.mode, st.highScore);
  }

  const panel = document.createElement("section");
  panel.id = "minigame-gameover";
  panel.className = "panel minigame-gameover";

  const h = document.createElement("h2");
  h.style.cssText = "margin:0; font-size:20px; color:var(--bad);";
  h.textContent = t("homerunDerby.gameOver");
  panel.appendChild(h);

  const sc = document.createElement("div");
  sc.style.cssText = "font-size:18px; font-weight:900;";
  sc.textContent = t("homerunDerby.finalScore", { score: st.score });
  panel.appendChild(sc);

  if (isNewRecord) {
    const nr = document.createElement("div");
    nr.style.cssText = "font-size:14px; font-weight:800; color:var(--accent-2);";
    nr.textContent = t("homerunDerby.newRecord");
    panel.appendChild(nr);
  }

  const hs = document.createElement("div");
  hs.className = "muted small";
  hs.textContent = t("homerunDerby.highScore", { score: st.highScore });
  panel.appendChild(hs);

  const btnRow = document.createElement("div");
  btnRow.className = "minigame-over-btns";

  if (!st.reviveUsed) {
    const revBtn = makeButton(
      isKo
        ? (st.mode === "bat" ? "광고 보고 이닝 연장 (아웃 0)" : "광고 보고 실점 복구 (-2실점)")
        : (st.mode === "bat" ? "Watch Ad: Reset Outs" : "Watch Ad: Recover 2 Runs"),
      "gold",
      async () => {
        revBtn.disabled = true;
        const ok = await showRewardedAd();
        if (ok) {
          sfx("good");
          startDuelGame(root, route, st.mode, true, st);
        } else {
          revBtn.disabled = false;
        }
      }
    );
    btnRow.appendChild(revBtn);
  }

  const retryBtn = makeButton(t("homerunDerby.restartBtn"), "primary", () => {
    sfx("good");
    startDuelGame(root, route, st.mode, false);
  });
  btnRow.appendChild(retryBtn);

  const backBtn = makeButton(t("homerunDerby.backToMenu"), "", () => {
    sfx("click");
    if (route) route("start");
    else renderHomerunDerby(root, route);
  });
  btnRow.appendChild(backBtn);

  panel.appendChild(btnRow);
  root.appendChild(panel);
}
