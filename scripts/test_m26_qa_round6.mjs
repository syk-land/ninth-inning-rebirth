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
const activeToasts = () => body.querySelectorAll(".kairo-toast");
const toast = async msg => {
  state.pendingToasts = [{ msg, kind: "info" }];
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
  state.pendingToasts = ["First", "Second", "Third"].map(msg => ({ msg, kind: "info" }));
  renderWeekly(root, () => {}, { fromTick: true });
  await Promise.resolve();
  assert.deepEqual(activeToasts().map(el => [el.textContent, el.hidden]), [["First", false], ["Second", false]]);
  run(1650);
  assert.equal(activeToasts()[0].style.opacity, undefined);
  run(600);
  assert.equal(activeToasts().length, 0);

  // Created under a modal: hidden, then shown for the full time after it closes.
  const shortModal = openModal();
  await toast("Fresh after closing");
  assert.equal(activeToasts()[0].hidden, true);
  run(900);
  shortModal.remove();
  run(150);
  assert.equal(activeToasts()[0].hidden, false);
  run(1650);
  assert.equal(activeToasts()[0].style.opacity, undefined);
  run(600);
  assert.equal(activeToasts().length, 0);

  // Covered mid-display: the covered time does not count.
  await toast("Covered mid-display");
  assert.equal(activeToasts()[0].hidden, false);
  run(900);
  const coverModal = openModal();
  run(3000);
  assert.equal(activeToasts().length, 1);
  assert.equal(activeToasts()[0].style.opacity, undefined);
  coverModal.remove();
  run(600);
  assert.equal(activeToasts()[0].style.opacity, undefined);
  run(900);
  assert.equal(activeToasts().length, 0);

  // A non-urgent toast hidden too long is dropped as stale.
  const longModal = openModal();
  await toast("주작기 탈락");
  run(4200);
  longModal.remove();
  run(300);
  assert.equal(activeToasts().length, 0);

  // An urgent toast is never dropped while hidden; it shows after the modal closes.
  const urgentModal = openModal();
  state.pendingToasts = [{ msg: "부상!", kind: "bad" }];
  renderWeekly(root, () => {}, { fromTick: true });
  await Promise.resolve();
  run(6000);
  urgentModal.remove();
  run(300);
  assert.deepEqual(activeToasts().map(el => [el.textContent, el.hidden]), [["부상!", false]]);
  run(2400);
  assert.equal(activeToasts().length, 0);

  const seasonModal = openModal();
  await toast("Clear on season end");
  state.season.finished = true;
  renderWeekly(root, () => {});
  seasonModal.remove();
  run(300);
  assert.equal(activeToasts().length, 0);
} finally {
  document.querySelector = querySelector;
  mock.timers.reset();
}

console.log("test_m26_qa_round6: ok");
