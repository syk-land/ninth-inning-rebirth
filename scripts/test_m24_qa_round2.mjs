import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";
import { body, MockElement } from "./_weekly_test_env.mjs";
import { ensureMasterDb } from "../src/data/dataLoader.js";
import { t } from "../src/i18n/index.js";
import { state } from "../src/state.js";
import { evaluateMetaAchievements } from "../src/systems/achievements.js";
import { startHighSchoolCareer } from "../src/systems/career.js";
import { drainGearAcquired } from "../src/systems/gearAcquired.js";
import { getPlayerTeam } from "../src/systems/league.js";
import { EVENTS } from "../src/systems/offseason.js";
import { createPlayer } from "../src/systems/player.js";

installTestGlobals();
document.querySelectorAll = selector => body.querySelectorAll(selector.replace(/^body > /, ":scope > "));
state.locale = "ko";
state.regression = { runs: 1, balance: 0, totalEarned: 0, unlockedItems: [], trophyGear: [] };
state.player = { tournamentHistory: [{ tournamentKey: "gold_lion", result: "champion" }] };

{
  const [rp, gear] = evaluateMetaAchievements();
  assert.equal(rp.id, "ACH_RUN_01");
  assert.equal(gear.id, "ACH_TOUR_GOLD_LION");
  assert.equal(gear.nameKo, "백호의 포효");
  assert.equal(gear.nameEn, "Roar of the White Tiger");
  assert.equal(gear.trophy.nameKo, "백호기 백호 각인 글러브");
  assert.deepEqual(drainGearAcquired(), [gear.trophy]);
  assert.equal(state.regression.balance, 100);
  assert.deepEqual(state.pendingToasts.map(toast => toast.msg), [`🏆 업적 달성: ${rp.nameKo} (${rp.rewardKo})`]);
  assert.equal(state.log.length, 2);
  assert.ok(state.log.some(entry => entry.msg.includes(gear.nameKo)));
  state.pendingToasts.length = 0;
}

for (const [outcome, expected] of [
  ["great", [["velocity", 12], ["breaking", 6]]],
  ["ok", [["velocity", 3]]],
  ["bad", [["velocity", -3], ["control", -2]]],
]) {
  const player = createPlayer({ name: "Two-way QA", talent: "all_round" });
  player.position = "TWO_WAY";
  Object.assign(player.pitcher, { velocity: 40, breaking: 40, control: 40 });
  const batterBefore = { ...player.batter };
  assert.deepEqual(EVENTS.mad_scientist_pitch[outcome](player), expected.map(([stat, delta]) => ({
    group: "pitcher", stat, delta,
  })));
  assert.deepEqual(player.batter, batterBefore);
}

const { renderWeekly } = await import("../src/views/weekly.js");
state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
state.player = createPlayer({ name: "Mobile QA", talent: "all_round" });
startHighSchoolCareer("Mobile QA", "all_round", null);
state.season.finished = true;
state.settings = { skipFinalsModal: false };
const root = body.appendChild(new MockElement("main"));
const render = () => renderWeekly(root, () => {});

{
  const opponent = state.league.teams.find(team => !team.isPlayerTeam);
  state.pendingFinal = { tournamentKey: "gold_lion", status: "announce", opponent, rolesPreroll: { pitch: true } };
  render();
  const final = body.querySelector("[data-modal='final']");
  assert.equal(final.querySelector("h2").textContent, "백호기 결승 진출!");
  assert.equal(final.dataset.noDismiss, "1"); // Used by the modal manager to suppress its close button.
  assert.deepEqual(final.querySelectorAll("button").map(button => button.textContent), [t("weekly.btnStartFinal")]);
  assert.equal(final.querySelector(".modal-close"), null);
  final.remove();
  state.pendingFinal = null;
}

{
  state.player.grade = 3;
  Object.assign(getPlayerTeam(state.league).record, { w: 27, l: 24 });
  for (const [locale, expected] of [["ko", "팀 27승 24패"], ["en", "Team 27-24"]]) {
    state.locale = locale;
    render();
    const [summaryColumn, detailColumn] = root.querySelector(".season-end-grid").children;
    const [header, careerPath] = summaryColumn.children;
    assert.ok(header.children[1].textContent.endsWith(` · ${expected}`));
    assert.equal(careerPath.querySelector("h3").textContent, t("careerPath.title"));
    assert.ok(careerPath.querySelectorAll("button").some(button => !button.disabled));
    assert.ok(detailColumn.querySelector("button"));
  }
}

{
  state.player.grade = 2;
  state.locale = "ko";
  const baseChanges = [
    { group: "batter", stat: "eye", delta: 0.75 },
    { group: "pitcher", stat: "velocity", delta: 0.75 },
    { group: "pitcher", stat: "breaking", delta: 3 },
    { group: "pitcher", stat: "control", delta: -1.15 },
  ];
  const eventChanges = [{ group: "pitcher", stat: "velocity", delta: 1.5 }];
  const storedChanges = structuredClone({ baseChanges, eventChanges });
  state.offseason = {
    selectedCategory: "intense", eventKey: "mad_scientist_pitch", decided: true, outcomeKind: "ok",
    baseChanges, eventChanges,
  };
  render();
  root.querySelector(".season-end-actions").querySelector(".primary").click();
  const result = body.querySelector("[data-modal='offseason']");
  assert.equal(result.querySelector("h2").textContent, t("offseason.summary"));
  assert.equal(result.querySelector("img").src, "assets/img/event-pitching.webp?v=1");
  const changes = result.querySelector(".offseason-changes");
  assert.equal(changes.style.maxHeight, undefined);
  assert.deepEqual(changes.children.map(row => row.children[1].textContent), ["+0.8", "+2.3", "+3", "-1.2"]);
  assert.deepEqual({ baseChanges, eventChanges }, storedChanges);
}

console.log("test_m24_qa_round2: ok");
