import assert from "node:assert/strict";
import { mock } from "node:test";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";
import { body, MockElement } from "./_weekly_test_env.mjs";
import { ensureMasterDb, setMasterDb } from "../src/data/dataLoader.js";
import { t } from "../src/i18n/index.js";
import { state } from "../src/state.js";
import { startHighSchoolCareer } from "../src/systems/career.js";
import { createPlayer } from "../src/systems/player.js";
import { pickDilemmaEvent } from "../src/systems/seasonEvents.js";

installTestGlobals();
const db = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
const draftChoiceIds = ["ev_hs_06_univ_vs_pro_dilemma", "ev_hs_14_pro_dream_vs_study"];

for (const id of draftChoiceIds) {
  const event = db.events.dilemmas.find(candidate => candidate.id === id);
  assert.ok(event, id);
  // An isolated candidate exercises the fallback that relaxes age requirements.
  setMasterDb({ events: { dilemmas: [event] } });
  for (const [stage, grade, age] of [["high", 1, 16], ["high", 2, 17], ["high", 2, 15], ["univ", 3, 21]]) {
    assert.equal(pickDilemmaEvent({ stage, grade, age }, null, () => 0), null, `${id} ${stage} grade ${grade}`);
  }
  assert.equal(pickDilemmaEvent({ stage: "high", grade: 3, age: 18 }, null, () => 0)?.id, id);
}
state.masterDb = setMasterDb(db);
assert.ok(pickDilemmaEvent({ stage: "high", grade: 1, age: 16 }, null, () => 0));

const { renderWeekly } = await import("../src/views/weekly.js");
const root = body.appendChild(new MockElement("main"));
state.player = createPlayer({ name: "QA Round 6", talent: "all_round" });
startHighSchoolCareer("QA Round 6", "all_round", null);
state.season.finished = true;

for (const { locale, exemption } of [
  { locale: "ko", exemption: /병역 면제/ },
  { locale: "en", exemption: /military service exemption/ },
]) {
  state.locale = locale;
  for (const eventKey of ["asian_games_run", "olympic_run"]) {
    state.offseason = { selectedCategory: "intl_tournament", eventKey, decided: true, outcomeKind: "great" };
    renderWeekly(root, () => {});
    const backdrop = body.querySelector("[data-modal='offseason']");
    const [headline, flavor] = backdrop.firstChild.children[2].children;
    assert.equal(headline.textContent, t("offseason.intlOutcome.gold"));
    assert.match(flavor.textContent, exemption);
    assert.doesNotMatch(flavor.textContent, /금메달|gold medal/i);
    backdrop.remove();
  }
}

state.offseason = null;
for (const [locale, title, subtitle] of [
  ["ko", "플레이오프", "5차전 · 5전 3선승"],
  ["en", "Playoffs", "Game 5 · Best of 5"],
]) {
  state.locale = locale;
  state.pendingPostseason = {
    status: "playing",
    round: "po",
    seriesLength: 5,
    seriesGames: Array(4).fill({}),
    result: {
      home: { team: { name: "Home", isPlayerTeam: true }, score: 0 },
      away: { team: { name: "Away" }, score: 0 },
    },
  };
  renderWeekly(root, () => {});
  const backdrop = body.querySelector("[data-modal='postseason']");
  const heading = backdrop.querySelector(".live-game-heading");
  assert.equal(heading.querySelector("h2").textContent, title);
  assert.equal(heading.querySelector(".live-game-subtitle").textContent, subtitle);
  backdrop.remove();
  backdrop.dispatchEvent(new Event("nir:modal-close"));
}
state.pendingPostseason = null;

mock.timers.enable({ apis: ["Date", "setTimeout"] });
const querySelector = document.querySelector;
document.querySelector = selector => selector.split(",").map(part => querySelector(part.trim())).find(Boolean) ?? null;
const shownToasts = () => body.querySelectorAll(".kairo-toast");
const toastMessages = () => shownToasts().map(el => el.textContent);
const enqueueToasts = async (messages, kind = "info") => {
  state.pendingToasts = messages.map(msg => ({ msg, kind }));
  renderWeekly(root, () => {}, { fromTick: true });
  await Promise.resolve();
};
const openModal = () => {
  const modal = body.appendChild(new MockElement("div"));
  modal.className = "modal-backdrop";
  return modal;
};

// Advance the clock in 150 ms steps so the chained toast clock runs like in a browser.
const run = ms => { for (let left = ms; left > 0; left -= 150) mock.timers.tick(Math.min(150, left)); };

try {
  state.season.finished = false;
  root.replaceChildren(new MockElement("div", { keep: "weekly-dashboard" }));
  await enqueueToasts(["First", "Second", "Third"]);
  assert.deepEqual(toastMessages(), ["First", "Second"]);
  run(1650);
  assert.equal(shownToasts()[0].style.opacity, undefined);
  run(600);
  assert.deepEqual(toastMessages(), ["Third"]);
  run(2250);
  assert.deepEqual(toastMessages(), []);

  // Overflow removes only the oldest non-urgent messages still waiting.
  await enqueueToasts(["Already shown"]);
  await enqueueToasts(["Oldest", "Second oldest", "Third", "Fourth", "Fifth", "Sixth"]);
  run(150);
  // One free visible slot raises the waiting cap to five, so only "Oldest" is dropped.
  assert.deepEqual(toastMessages(), ["Already shown", "Second oldest"]);
  run(2250);
  assert.deepEqual(toastMessages(), ["Third", "Fourth"]);
  run(2250);
  assert.deepEqual(toastMessages(), ["Fifth", "Sixth"]);
  run(2250);
  assert.deepEqual(toastMessages(), []);

  // Created under a modal: hidden, then shown for the full time after it closes.
  const shortModal = openModal();
  await enqueueToasts(["Fresh after closing"]);
  assert.deepEqual(toastMessages(), []);
  run(900);
  shortModal.remove();
  run(150);
  assert.deepEqual(toastMessages(), ["Fresh after closing"]);
  run(1650);
  assert.equal(shownToasts()[0].style.opacity, undefined);
  run(600);
  assert.deepEqual(toastMessages(), []);

  // Covered mid-display: the covered time does not count.
  await enqueueToasts(["Covered mid-display"]);
  assert.deepEqual(toastMessages(), ["Covered mid-display"]);
  run(900);
  const coverModal = openModal();
  run(3000);
  assert.equal(shownToasts().length, 1);
  assert.equal(shownToasts()[0].style.opacity, undefined);
  coverModal.remove();
  run(600);
  assert.equal(shownToasts()[0].style.opacity, undefined);
  run(900);
  assert.deepEqual(toastMessages(), []);

  // A non-urgent toast hidden too long is dropped as stale.
  const longModal = openModal();
  await enqueueToasts(["주작기 탈락"]);
  run(4200);
  longModal.remove();
  run(300);
  assert.deepEqual(toastMessages(), []);

  // All urgent toasts survive a long modal and show two at a time.
  const urgentModal = openModal();
  await enqueueToasts(["부상!", "Urgent two", "Urgent three"], "bad");
  run(6000);
  assert.deepEqual(toastMessages(), []);
  urgentModal.remove();
  run(150);
  assert.deepEqual(toastMessages(), ["부상!", "Urgent two"]);
  run(2250);
  assert.deepEqual(toastMessages(), ["Urgent three"]);
  run(2250);
  assert.deepEqual(toastMessages(), []);

  // A wall-clock jump still counts as only one short tick while covered.
  const delayModal = openModal();
  await enqueueToasts(["Fresh despite delayed tick"]);
  mock.timers.setTime(Date.now() + 5000);
  mock.timers.tick(0);
  delayModal.remove();
  run(150);
  assert.deepEqual(toastMessages(), ["Fresh despite delayed tick"]);
  run(2250);

  // A burst of six uncovered alerts shows the first two and keeps the next four queued.
  state.pendingToasts = ["b1", "b2", "b3", "b4", "b5", "b6"].map(msg => ({ msg, kind: "info" }));
  renderWeekly(root, () => {}, { fromTick: true });
  await Promise.resolve();
  run(150);
  assert.deepEqual(toastMessages(), ["b1", "b2"]);
  run(9000);
  assert.deepEqual(toastMessages(), []);

  await enqueueToasts(["Already shown before season end"], "bad");
  const seasonModal = openModal();
  await enqueueToasts(["Clear on season end"]);
  await enqueueToasts(["Urgent through season end"], "bad");
  state.season.finished = true;
  renderWeekly(root, () => {});
  assert.deepEqual(toastMessages(), []);
  seasonModal.remove();
  run(300);
  assert.deepEqual(toastMessages(), ["Urgent through season end"]);
  run(2250);

  const routeModal = openModal();
  await enqueueToasts(["Clear on route"]);
  await enqueueToasts(["Urgent through route"], "bad");
  window.dispatchEvent(new CustomEvent("nir:route", { detail: { view: "menu" } }));
  routeModal.remove();
  run(150);
  assert.deepEqual(toastMessages(), ["Urgent through route"]);
  run(2250);
} finally {
  document.querySelector = querySelector;
  mock.timers.reset();
}

console.log("test_m26_qa_round6: ok");
