import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";
import { ensureMasterDb } from "../src/data/dataLoader.js";
import { t } from "../src/i18n/index.js";
import { loadGame, resetState, saveGame, state } from "../src/state.js";
import {
  applyCategoryAndPickEvent, getAvailableCategories, getIntlTournamentKey,
} from "../src/systems/offseason.js";
import { createPlayer, emptyStats } from "../src/systems/player.js";
import {
  allStarSelection, applyIntlTournamentReward, checkScheduledEvents, finishIntlBracket,
  simulateIntlBracket, simulateIntlFinal,
} from "../src/systems/seasonEvents.js";
import { createSeededRng } from "../src/systems/shareAndChallenge.js";

installTestGlobals();
state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
state.league = { teams: [{ isPlayerTeam: true }] };

function withSeed(seed, run) {
  const previousRandom = Math.random;
  Math.random = createSeededRng(seed);
  try {
    return run();
  } finally {
    Math.random = previousRandom;
  }
}

function makePlayer(stage = "pro1") {
  const player = withSeed("m22-player", () => createPlayer({ name: "Selection test", talent: "all_round" }));
  player.stage = stage;
  player.primaryRole = "batter";
  player.fame = 250;
  for (const stat of Object.keys(player.batter)) player.batter[stat] = stage === "high" ? 90 : 145;
  return player;
}

const qualifyingBatting = { pa: 120, ab: 100, h: 27, hr: 6, bb: 12, hbp: 3, sf: 5, tb: 50 };
const batterReason = {
  reasonKo: "타율 .270 · 6홈런 · OPS .850",
  reasonEn: "AVG .270 · 6 HR · OPS .850",
};
const player = makePlayer();
const july = { year: 2031, month: 7, dayOfMonth: 12 };

// Reputation and career totals cannot qualify a bench player.
Object.assign(player.careerStats, qualifyingBatting, { hr: 100, w: 30 });
assert.equal(allStarSelection(player), null);
checkScheduledEvents(player, july);
assert.equal(state.pendingEvents.length, 0);

for (const [stats, expected] of [
  [qualifyingBatting, batterReason],
  [{ ...qualifyingBatting, tb: 49 }, null],
  [{ ...qualifyingBatting, pa: 119, sf: 4 }, null],
  [{ pa: 80, ab: 72, h: 24, hr: 15, bb: 8, tb: 69 }, { reasonKo: "타율 .333 · 15홈런 · OPS 1.358", reasonEn: "AVG .333 · 15 HR · OPS 1.358" }],
  [{ ip: 45, ipOuts: 134, er: 15 }, null],
  [{ ipOuts: 135, er: 15, w: 8 }, { reasonKo: "평균자책 3.00 · 8승", reasonEn: "ERA 3.00 · 8 W" }],
  [{ ipOuts: 180, er: 22 }, { reasonKo: "평균자책 3.30 · 0승", reasonEn: "ERA 3.30 · 0 W" }],
  [{ ipOuts: 179, er: 22, w: 8, sv: 14 }, null],
  [{ sv: 15 }, { reasonKo: "15세이브", reasonEn: "15 SV" }],
  [{ w: 9 }, { reasonKo: "9승", reasonEn: "9 W" }],
]) {
  player.seasonStats = { ...emptyStats(), ...stats };
  assert.deepEqual(allStarSelection(player), expected, JSON.stringify(stats));
}
player.seasonStats = { ip: 45 + 1 / 3, er: 16 };
assert.equal(allStarSelection(player)?.reasonEn, "ERA 3.18 · 0 W");

// Keep the existing date, league, fame and ability gates. Snapshot both reasons when queued.
player.seasonStats = { ...emptyStats(), ...qualifyingBatting };
const lowRated = { ...player, batter: {}, pitcher: {}, processedEvents: {} };
checkScheduledEvents(lowRated, july);
checkScheduledEvents({ ...player, stage: "pro2" }, july);
checkScheduledEvents({ ...player, fame: 199 }, july);
checkScheduledEvents(player, { ...july, dayOfMonth: 19 });
assert.equal(state.pendingEvents.length, 0);
checkScheduledEvents(player, july);
player.seasonStats = emptyStats();
checkScheduledEvents(player, july);
assert.deepEqual(state.pendingEvents, [{
  key: "all_star", type: "modal", handlerKey: "allStarLive", year: july.year, ...batterReason,
}]);

// The existing category path consumes the accepted invitation and preserves its event mapping.
const fameBefore = player.fame;
applyIntlTournamentReward(player, "asian_games", 2030);
assert.equal(player.fame, fameBefore + 6);
assert.deepEqual(getAvailableCategories(player), ["intl_tournament"]);
const { eventKey, baseChanges } = applyCategoryAndPickEvent(player, "intl_tournament");
assert.equal(eventKey, "asian_games_run");
assert.equal(getIntlTournamentKey(eventKey), "asian_games");
assert.equal(player.pendingTournament, null);
assert.equal(player.fame, fameBefore + 16);

const bracketPlayer = makePlayer();
function partialBracket(seed) {
  return withSeed(`m22-bracket-${seed}`, () => simulateIntlBracket(bracketPlayer, { tournamentKey: "asian_games", stopBeforeFinal: true }));
}

const lostQf = partialBracket(1);
assert.deepEqual(lostQf.rounds.map(round => [round.round, round.won]), [["qf", false]]);
assert.equal(lostQf.placement, "none");
assert.equal(lostQf.awaitingFinal, undefined);

const lostSf = partialBracket(2);
assert.deepEqual(lostSf.rounds.map(round => [round.round, round.won]), [["qf", true], ["sf", false], ["bronze", true]]);
assert.equal(lostSf.placement, "bronze");
assert.equal(lostSf.awaitingFinal, undefined);

const partial = partialBracket(7);
assert.equal(partial.awaitingFinal, true);
assert.deepEqual(partial.rounds.map(round => [round.round, round.won]), [["qf", true], ["sf", true]]);
const my = score => ({ score, team: { isPlayerTeam: true, name: "National Team" } });
const opp = score => ({ score, team: { isPlayerTeam: false, name: "Final opponent" } });
const opponentId = partial.finalOpponent;
assert.deepEqual(finishIntlBracket(partial, { home: my(5), away: opp(3) }), {
  placement: "gold",
  outcomeKind: "great",
  rounds: [...partial.rounds, { round: "final", opponentId, my: 5, opp: 3, won: true }],
});
assert.deepEqual(finishIntlBracket(partial, { home: opp(4), away: my(2) }), {
  placement: "silver",
  outcomeKind: "ok",
  rounds: [...partial.rounds, { round: "final", opponentId, my: 2, opp: 4, won: false }],
});

const finalGame = withSeed("m22-final", () => simulateIntlFinal(bracketPlayer, { bracket: partial }));
assert.equal(finalGame.away.team.name, t("seasonEvent.intlNation." + opponentId));
assert.notEqual(finalGame.home.score, finalGame.away.score);
state.player = bracketPlayer;
state.offseason = { selectedCategory: "intl_tournament", eventKey, baseChanges, decided: false, bracket: partial, finalGame };
assert.equal(saveGame(), true);
const checkpoint = JSON.stringify(state.offseason);
resetState();
assert.equal(loadGame(), true);
assert.equal(JSON.stringify(state.offseason), checkpoint);

// Youth World Cup uses the complete automatic bracket regardless of the live-final setting.
const youth = makePlayer("high");
const youthBracket = () => withSeed("m22-bracket-2", () => simulateIntlBracket(youth));
const defaultResult = youthBracket();
assert.deepEqual(defaultResult.rounds.map(round => round.round), ["qf", "sf", "final"]);
assert.equal(defaultResult.awaitingFinal, undefined);
state.settings = { skipFinalsModal: true };
assert.deepEqual(youthBracket(), defaultResult);

console.log("test_m22_season_events: ok");
