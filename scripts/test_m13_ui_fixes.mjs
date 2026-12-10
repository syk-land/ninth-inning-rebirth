import assert from "node:assert/strict";
import { body, MockElement } from "./_weekly_test_env.mjs";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();
const { state, loadGame, resetState } = await import("../src/state.js");
const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { startHighSchoolCareer, transitionToStage, replaySeasonFromSnapshot } = await import("../src/systems/career.js");
const { createSeededRng } = await import("../src/systems/shareAndChallenge.js");
const { createGameDate } = await import("../src/systems/tick.js");
const { createPlayer } = await import("../src/systems/player.js");
const { checkPostseasonAdvance } = await import("../src/systems/postseason.js");
const { checkOverseasWindowEligibility } = await import("../src/systems/overseasWindow.js");
const { renderWeekly, rollClutchFallback } = await import("../src/views/weekly.js");
const { showOverseasAndReturnModal } = await import("../src/views/overseasModal.js");
const { showRewardedAd } = await import("../src/systems/ads.js");
const { t } = await import("../src/i18n/index.js");

Math.random = createSeededRng("M13_UI_FIXES");
const db = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
const route = () => {};
const root = body.appendChild(new MockElement("main"));
const retainedDashboard = () => root.replaceChildren(new MockElement("div", { keep: "weekly-dashboard" }));
const render = () => renderWeekly(root, route, { fromTick: true });
const modal = key => body.querySelector(`[data-modal='${key}']`);
function button(textKey, container) {
  const found = container.querySelectorAll("button").find(node => node.textContent === t(textKey));
  assert.ok(found, `Missing button ${textKey}`);
  return found;
}
function dismiss(backdrop) {
  backdrop.remove();
  backdrop.dispatchEvent(new Event("nir:modal-close"));
}

function startCareer() {
  resetState();
  state.masterDb = db;
  state.gameDate = createGameDate();
  state.player = createPlayer({ name: "UI Rookie", talent: "all_round" });
  startHighSchoolCareer("UI Rookie", "all_round", null);
  state.player.primaryRole = "batter";
  for (const stat of Object.keys(state.player.batter)) state.player.batter[stat] = 155;
  transitionToStage("pro1");
  retainedDashboard();
}

startCareer();
state.league.teams.find(team => team.isPlayerTeam).record.w = 95;
state.pendingPostseason = checkPostseasonAdvance(state.player, state.league);
assert.ok(state.pendingPostseason);
state.season.finished = true;
render();
const ps = state.pendingPostseason;
ps.rolesPreroll = { bat: true, pitch: false };
const beforePa = state.player.seasonStats.pa;
const beforeGames = state.player.seasonStats.games;
const beforeContact = state.player.batter.contact;
button("postseason.btnPlay", modal("postseason")).click();
assert.ok(ps.result.mainPlayer.batterBox.pa > 0);
assert.equal(state.player.seasonStats.pa, beforePa);
assert.equal(state.player.batter.contact, beforeContact);
const skipPostseason = button("weekly.btnSkipLive", modal("postseason"));
skipPostseason.click();
assert.equal(ps.status, "result");
assert.equal(ps.result._seasonStatsMerged, true);
skipPostseason.click();
assert.equal(state.player.seasonStats.pa, beforePa + ps.result.mainPlayer.batterBox.pa);
assert.equal(state.player.seasonStats.games, beforeGames + 1);
assert.ok(state.player.batter.contact > beforeContact);
dismiss(modal("postseason"));
assert.ok(loadGame());
render();
assert.equal(state.player.seasonStats.pa, beforePa + ps.result.mainPlayer.batterBox.pa);
assert.equal(state.player.seasonStats.games, beforeGames + 1);
dismiss(modal("postseason"));

// 국제대회: 라이브 경기 없이 참가 여부부터 묻는다 → 참가 시 휴식기 대회 예약.
{
  startCareer();
  state.pendingEvents = [{ key: "wbc", handlerKey: "intlTournamentLive", year: state.gameDate.year }];
  const fame = state.player.fame;
  render();
  button("seasonEvent.intlAccept", modal("seasonEvent")).click();
  assert.ok(state.player.fame > fame);
  assert.equal(state.player.pendingTournament?.key, "wbc");
  assert.equal(state.pendingEvents.length, 0);
}

for (const [key, handlerKey, prefix] of [
  ["all_star", "allStarLive", "allStar"],
]) {
  startCareer();
  state.pendingEvents = [{ key, handlerKey, year: state.gameDate.year }];
  const ev = state.pendingEvents[0];
  const fame = state.player.fame;
  const pa = state.player.seasonStats.pa;
  render();
  button(`seasonEvent.${prefix}BtnPlay`, modal("seasonEvent")).click();
  assert.ok(ev.result);
  assert.equal(state.player.fame, fame);
  button("weekly.btnSkipLive", modal("seasonEvent")).click();
  assert.equal(ev.rewardGranted, true);
  assert.equal(ev.status, "result");
  assert.ok(state.player.fame > fame);
  const rewardedFame = state.player.fame;
  const finalPa = pa + (ev.result.mainPlayer?.batterBox?.pa ?? 0);
  assert.equal(state.player.seasonStats.pa, finalPa);

  // A process restart drops the DOM, while the pending result survives in the save.
  modal("seasonEvent").remove();
  assert.ok(loadGame());
  render();
  assert.equal(state.player.fame, rewardedFame);
  assert.equal(state.player.seasonStats.pa, finalPa);
  assert.ok(button(`seasonEvent.${prefix}BtnEnd`, modal("seasonEvent")));
  dismiss(modal("seasonEvent"));
  assert.ok(loadGame());
  assert.equal(state.pendingEvents.length, 0);
}

startCareer();
state.pendingEvents = [{ key: "all_star", handlerKey: "allStarLive", year: state.gameDate.year }];
render();
button("seasonEvent.allStarBtnPlay", modal("seasonEvent")).click();
const pendingSkip = button("weekly.btnSkipLive", modal("seasonEvent"));
const fameAtClose = state.player.fame;
dismiss(modal("seasonEvent"));
pendingSkip.click();
await Promise.resolve();
assert.equal(state.player.fame, fameAtClose);
assert.equal(state.pendingEvents.length, 0);
assert.equal(modal("seasonEvent"), null);

assert.equal(await showRewardedAd(), true, "Standalone web fallback");
window.sdk = {};
assert.equal(await showRewardedAd(), true, "No usable ad SDK: fallback reward (don't block progress)");
window.sdk.showBanner = () => {};
for (const [name, expected] of [
  ["AD_CANCELED", false], ["AD_SKIPPED", false], ["AD_ERROR", true],
  ["SDK_REWARDED_NOT_AVAILABLE", true], ["SDK_GAME_START", true],
  ["SDK_REWARDED_WATCH_COMPLETE", true], ["AD_COMPLETE", true],
]) {
  const result = showRewardedAd();
  window.dispatchEvent(new CustomEvent("gm-sdk-event", { detail: { name } }));
  assert.equal(await result, expected, name);
}
const setTimeoutReal = globalThis.setTimeout;
try {
  globalThis.setTimeout = (callback, delay) => {
    return setTimeoutReal(callback, 0);
  };
  assert.equal(await showRewardedAd(), true, "No ad started within 8s: no-fill fallback");
  const started = showRewardedAd();
  window.dispatchEvent(new CustomEvent("gm-sdk-event", { detail: { name: "SDK_GAME_PAUSE" } }));
  window.dispatchEvent(new CustomEvent("gm-sdk-event", { detail: { name: "SDK_GAME_START" } }));
  assert.equal(await started, false, "Ad started then closed without completion: no reward");
} finally {
  globalThis.setTimeout = setTimeoutReal;
}
delete window.sdk;

const nativeListeners = new Map();
let earnNativeReward = false;
window.Capacitor = {
  isNativePlatform: () => true,
  Plugins: {
    AdMob: {
      initialize: async () => {},
      addListener: async (name, handler) => {
        nativeListeners.set(name, handler);
        return { remove: async () => nativeListeners.delete(name) };
      },
      prepareRewardVideoAd: async () => {},
      showRewardVideoAd: () => {
        if (earnNativeReward) nativeListeners.get("onRewardedVideoAdReward")();
        nativeListeners.get("onRewardedVideoAdDismissed")();
        return new Promise(() => {});
      },
    },
  },
};
assert.equal(await showRewardedAd(), false, "Native dismissal without an earned reward");
assert.equal(nativeListeners.size, 0);
earnNativeReward = true;
assert.equal(await showRewardedAd(), true, "Native earned reward before dismissal");
assert.equal(nativeListeners.size, 0);
delete window.Capacitor;

startCareer();
state.player.kboSeasons = 6;
const eligibility = checkOverseasWindowEligibility(state.player);
assert.ok(eligibility?.eligible);
const openMarket = () => showOverseasAndReturnModal({ overseasElig: eligibility, route });
openMarket();
modal("overseasD30").querySelector("#open-d30-window-btn").click();
let session = state.season.overseasMarket.session;
while (!session.pendingChoice) modal("overseasD30").querySelector("#d30-step-btn").click();
assert.equal(session.dayLeft, 20);
modal("overseasD30").querySelector("[data-choice-opt='aggressive_pr']").click();
while (!session.pendingChoice) modal("overseasD30").querySelector("#d30-step-btn").click();
assert.equal(session.dayLeft, 11);
modal("overseasD30").querySelector("[data-choice-opt='join_showcase']").click();
let offer = session.activeOffers.find(item => item.canAttachMlbClause);
while (!offer && !session.finished) {
  modal("overseasD30").querySelector("#d30-step-btn").click();
  offer = session.activeOffers.find(item => item.canAttachMlbClause);
}
assert.ok(offer);
const clause = modal("overseasD30").querySelector(`[data-npb-clause='${offer.id}']`);
clause.checked = true;
clause.dispatchEvent(new Event("change"));
const savedMarket = structuredClone(state.season.overseasMarket);
const savedStamina = state.player.stamina;
const oldMarketModal = modal("overseasD30");
oldMarketModal.close();
oldMarketModal.remove();
assert.ok(loadGame());
openMarket();
assert.deepEqual(state.season.overseasMarket, savedMarket);
assert.equal(state.player.stamina, savedStamina);
assert.equal(modal("overseasD30").querySelector(`[data-npb-clause='${offer.id}']`).checked, true);
modal("overseasD30").querySelector(`[data-sign-offer='${offer.id}']`).click();
assert.equal(state.season.overseasMarket, undefined);
assert.ok(state.player.npbMlbClause?.active);
const signedMoney = state.player.money;
const signedFame = state.player.fame;
assert.equal(replaySeasonFromSnapshot().ok, true);
assert.equal(state.player.money, signedMoney);
assert.equal(state.player.fame, signedFame);

const low = {
  batter: { contact: 40, power: 40, eye: 40 },
  pitcher: { velocity: 40, control: 40, breaking: 40 },
};
const high = {
  batter: { contact: 200, power: 200, eye: 200 },
  pitcher: { velocity: 200, control: 200, breaking: 200 },
};
assert.equal(rollClutchFallback(low, "batter", () => 0.29), "1B");
assert.equal(rollClutchFallback(low, "batter", () => 0.31), "OUT");
assert.equal(rollClutchFallback(high, "batter", () => 0.44), "1B");
assert.equal(rollClutchFallback(high, "batter", () => 0.46), "OUT");
assert.equal(rollClutchFallback(low, "pitcher", () => 0.34), "K");
assert.equal(rollClutchFallback(low, "pitcher", () => 0.36), "1B");
assert.equal(rollClutchFallback(high, "pitcher", () => 0.49), "K");
assert.equal(rollClutchFallback(high, "pitcher", () => 0.51), "1B");

console.log("M13_UI_FIXES_PASS");

// Live game: stolen-base events are not plate appearances and must never open an interactive at-bat.
{
  const { isLogOnlyLiveEvent } = await import("../src/views/weekly.js");
  const { clampImpossibleBattingStats } = await import("../src/state.js");
  assert.equal(isLogOnlyLiveEvent({ role: "batter", type: "SB" }), true);
  assert.equal(isLogOnlyLiveEvent({ role: "batter", type: "CS" }), true);
  assert.equal(isLogOnlyLiveEvent({ role: "system", type: "PIT_CHANGE" }), true);
  assert.equal(isLogOnlyLiveEvent({ role: "batter", type: "1B" }), false);
  const inflated = { seasonStats: { pa: 2, ab: 2, h: 3, hr: 2, tb: 10 }, careerStats: { ab: 10, h: 4, hr: 1 }, careerHistory: [{ stats: { ab: 1, h: 2, hr: 2 } }] };
  clampImpossibleBattingStats(inflated);
  assert.deepEqual([inflated.seasonStats.h, inflated.seasonStats.hr, inflated.seasonStats.tb], [2, 2, 8]);
  assert.equal(inflated.careerStats.h, 4);
  assert.deepEqual([inflated.careerHistory[0].stats.h, inflated.careerHistory[0].stats.hr], [1, 1]);
  console.log("M13_SB_LIVE_EVENT_PASS");
}
