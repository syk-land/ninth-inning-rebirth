import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";
import { body, MockElement } from "./_weekly_test_env.mjs";
import { ensureMasterDb } from "../src/data/dataLoader.js";
import { t } from "../src/i18n/index.js";
import { createPOVScene } from "../src/render/finalAnim.js";
import { loadGame, resetState, saveGame, state } from "../src/state.js";
import { startHighSchoolCareer } from "../src/systems/career.js";
import { createPlayer } from "../src/systems/player.js";
import { simulateIntlBracket, simulateIntlFinal } from "../src/systems/seasonEvents.js";
import { createSeededRng } from "../src/systems/shareAndChallenge.js";

installTestGlobals();
globalThis.Image = class { async decode() {} };
const { renderWeekly } = await import("../src/views/weekly.js");
state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
state.player = createPlayer({ name: "Final QA", talent: "all_round" });
startHighSchoolCareer("Final QA", "all_round", null);

{
  const root = body.appendChild(new MockElement("main"));
  root.appendChild(new MockElement("div", { keep: "weekly-dashboard" }));
  const scenario = state.masterDb.events.clutchScenarios.find(s => s.id === "cl_bat_01_ninth_2out_loaded_down2");
  const home = { team: { name: "Home" } };
  const away = { team: { name: "Away" } };
  const buttons = (locale, outs, runners) => {
    state.locale = locale;
    const clutch = { inning: 9, half: "bottom", outs, runners, away: 3, home: 2 };
    state.season.weekResults = [{ home, away, clutch }];
    state.pendingClutch = { scenario, game: { gameIndex: 0 } };
    renderWeekly(root, () => {}, { fromTick: true });
    const dialog = body.querySelector("[data-modal='clutch']");
    const choices = dialog.querySelectorAll("button").map(btn => btn.textContent).join("\n");
    dialog.remove();
    return choices;
  };

  const firstOnlyKo = buttons("ko", 2, [true, false, false]);
  assert.match(firstOnlyKo, /주력과 번트 특능을 살려 내야안타/);
  assert.match(firstOnlyKo, /볼넷을 노린다/);
  assert.doesNotMatch(firstOnlyKo, /스퀴즈|밀어내기/);
  assert.doesNotMatch(buttons("en", 2, [true, false, false]), /squeeze|force in a run/i);
  assert.match(buttons("ko", 1, [false, false, true]), /스퀴즈/);
  assert.match(buttons("en", 1, [false, false, true]), /squeeze bunt/);
  const loadedKo = buttons("ko", 2, [true, true, true]);
  assert.match(loadedKo, /밀어내기/);
  assert.doesNotMatch(loadedKo, /스퀴즈/);
  state.pendingClutch = null;
  root.remove();
}

for (const [locale, mode, expected] of [
  ["ko", "pit", "빠른 승부 결과"],
  ["en", "pit", "Quick Showdown Result"],
  ["ko", "bat", "빠른 타석 결과"],
  ["en", "bat", "Quick PA Resolve"],
]) {
  state.locale = locale;
  const scene = createPOVScene(mode);
  scene.stageEl.closest = () => null; // Scene is mounted outside a modal in this fixture.
  body.appendChild(scene.el);
  const play = scene.playPitch({ type: "OUT" });
  const overlay = scene.el.querySelector(".pov-prep-overlay");
  const [, skip] = overlay.querySelectorAll("button");
  assert.equal(skip.textContent, expected);
  skip.click();
  await play;
  assert.equal(scene.el.querySelector(".pov-prep-overlay"), null);
  scene.destroy();
  scene.el.remove();
}

{
  state.player.stage = "pro1";
  state.player.primaryRole = "batter";
  for (const stat of Object.keys(state.player.batter)) state.player.batter[stat] = 145;
  state.gameDate = { year: 2031 };
  const previousRandom = Math.random;
  try {
    for (const [tournamentKey, eventKey, qf, finalists] of [
      ["asian_games", "asian_games_run", ["ph", "th", "cn"], ["tw", "jp"]],
      ["premier12", "premier12_run", ["nl", "au", "cu"], ["jp", "us", "tw"]],
      ["wbc", "wbc_run", ["nl", "cu", "it"], ["jp", "us", "do"]],
      ["olympics", "olympic_run", ["mx", "cu", "do"], ["jp", "us", "cu"]],
    ]) {
      state.locale = "ko";
      Math.random = createSeededRng("m22-bracket-7");
      const bracket = simulateIntlBracket(state.player, { tournamentKey, stopBeforeFinal: true });
      assert.equal(bracket.awaitingFinal, true, tournamentKey);
      assert.ok(qf.includes(bracket.rounds[0].opponentId));
      assert.ok(finalists.includes(bracket.finalOpponent));
      assert.equal(new Set([...bracket.rounds.map(r => r.opponentId), bracket.finalOpponent]).size, 3);
      const finalGame = simulateIntlFinal(state.player, { tournamentKey, bracket });
      const opponent = finalGame.away.team.name;
      assert.match(opponent, /^[가-힣]+$/);
      assert.doesNotMatch(opponent, /상대국/);

      state.offseason = { selectedCategory: "intl_tournament", eventKey, bracket, finalGame, decided: false };
      assert.equal(saveGame(), true);
      resetState();
      assert.equal(loadGame(), true);
      assert.equal(state.offseason.bracket.finalOpponent, bracket.finalOpponent);

      const reloaded = { tournamentKey, bracket: state.offseason.bracket, savedGame: state.offseason.finalGame };
      assert.equal(simulateIntlFinal(state.player, reloaded).away.team.name, opponent);
      state.locale = "en";
      assert.equal(simulateIntlFinal(state.player, reloaded).away.team.name, t("seasonEvent.intlNation." + bracket.finalOpponent));
      assert.match(reloaded.savedGame.away.team.name, /^[A-Z][A-Za-z ]+$/);
      assert.equal(reloaded.savedGame.away.score, finalGame.away.score);
    }
  } finally {
    Math.random = previousRandom;
  }

  state.locale = "ko";
  const legacyBracket = { awaitingFinal: true, rounds: [{ round: "qf" }, { round: "sf" }] };
  const oldGame = {
    home: { team: { isPlayerTeam: true, name: "국가대표팀" }, score: 2 },
    away: { team: { name: "결승 상대국" }, score: 3 },
    winner: "결승 상대국",
  };
  assert.equal(simulateIntlFinal(state.player, { tournamentKey: "asian_games", bracket: legacyBracket, savedGame: oldGame }), oldGame);
  assert.match(oldGame.away.team.name, /^(대만|일본)$/);
  assert.equal(oldGame.winner, oldGame.away.team.name);
  assert.equal(oldGame.away.score, 3);
}

{
  const parent = new MockElement("div");
  const other = new MockElement("div");
  const node = parent.appendChild(new MockElement("span"));
  const ref = other.appendChild(new MockElement("span"));
  assert.throws(() => parent.insertBefore(node, ref), { name: "NotFoundError" });
  assert.deepEqual(parent.children, [node]);
  assert.deepEqual(other.children, [ref]);
  assert.equal(parent.insertBefore(node, node), node);
  assert.equal(parent.insertBefore(ref, null), ref);
  assert.deepEqual(parent.children, [node, ref]);
}

console.log("test_m25_final_qa: ok");
