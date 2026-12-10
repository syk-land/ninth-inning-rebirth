import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";
import { ensureMasterDb } from "../src/data/dataLoader.js";
import { setLocale, t } from "../src/i18n/index.js";
import { state, resetState, saveGame, loadGame } from "../src/state.js";
import {
  applyFreeAgencyDecision, applyTradeAccept, checkFreeAgency, replaySeasonFromSnapshot,
  startHighSchoolCareer, transitionAfterSeason, transitionToStage,
} from "../src/systems/career.js";
import { purchaseCareerShopItem } from "../src/systems/economy.js";
import { simulateFinal } from "../src/systems/finals.js";
import { getPlayerTeam } from "../src/systems/league.js";
import { applyMilitaryService } from "../src/systems/military.js";
import { BATTER_STATS, createPlayer, getEffectiveBatter, getEffectivePitcher } from "../src/systems/player.js";
import { simulatePostseasonGame } from "../src/systems/postseason.js";
import { simulateGame } from "../src/systems/simulator.js";
import { createGameDate } from "../src/systems/tick.js";
import { advanceToNextSeason, endWeek } from "../src/systems/week.js";

installTestGlobals();
const masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });

function withSeed(seed, run) {
  const original = Math.random;
  Math.random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  try {
    return run();
  } finally {
    Math.random = original;
  }
}

function startCareer(stage = "pro1", locale = "en") {
  return withSeed(42, () => {
    resetState();
    setLocale(locale);
    state.masterDb = masterDb;
    state.gameDate = createGameDate();
    state.player = createPlayer({ name: "Regression Test", talent: "all_round", favoriteClubId: "kbo_busan" });
    if (stage === "high") startHighSchoolCareer(state.player.name, state.player.talent, "hs_seoul_01");
    else transitionToStage(stage, null, { clubId: "kbo_busan" });
    return state.player;
  });
}

function otherTeam() {
  return state.league.teams.find(team => !team.isPlayerTeam);
}

// 1. Games outside the regular season must leave both clubs' standings intact.
for (const [stage, simulate] of [
  ["high", simulateFinal],
  ["pro1", (player, league, opponent) => simulatePostseasonGame(player, league, opponent, league.stage)],
]) {
  const player = startCareer(stage);
  const team = getPlayerTeam(state.league);
  const opponent = otherTeam();
  team.record = { w: 70, l: 30, t: 1 };
  opponent.record = { w: 60, l: 40, t: 1 };
  const before = state.league.teams.map(tm => ({ ...tm.record }));
  const result = withSeed(2, () => simulate(player, state.league, opponent));
  assert.ok(result.winner);
  assert.deepEqual(state.league.teams.map(tm => tm.record), before);
  advanceToNextSeason();
  assert.deepEqual(player.careerHistory.at(-1).teamRecord, before[state.league.teams.indexOf(team)]);
}

// 2. Leaving for a new club must preserve the old record and contribution, including across a save.
for (const transfer of [
  (player, name) => applyFreeAgencyDecision(player, "leave", name),
  applyTradeAccept,
]) {
  const player = startCareer();
  const oldClub = player.clubId;
  const target = otherTeam();
  state.season.finished = true;
  getPlayerTeam(state.league).record = { w: 70, l: 30, t: 0 };
  Object.assign(player.seasonStats, { games: 80, pa: 300, ab: 270, h: 120, bb: 30, tb: 225 });
  withSeed(7, () => transfer(player, target.name));
  assert.equal(player.clubId, target.clubId);
  assert.equal(getPlayerTeam(state.league).record.w, 0);
  assert.equal(saveGame(), true);
  resetState();
  assert.equal(loadGame(), true);
  advanceToNextSeason();
  const record = state.player.careerHistory.at(-1);
  assert.equal(record.clubId, oldClub);
  assert.equal(record.teamRecord.w, 70);
  assert.ok(record.standings.some(team => team.name === record.teamName && team.w === 70));
  assert.equal(record.stats.games, 80);
  assert.ok(state.player.clubStrengthBoosts[oldClub] > 0);
  assert.equal(state.player.clubStrengthBoosts[target.clubId], undefined);
}

// 3. Credit only pre-enlistment KBO days and advance age/year after the separate Sangmu season.
{
  const player = startCareer();
  player.age = 22;
  const startYear = state.gameDate.year;
  const oldClub = player.clubId;
  getPlayerTeam(state.league).record.w = 12;
  Object.assign(player.seasonStats, { games: 12, h: 15 });
  const result = applyMilitaryService(player, "sangmu", { forcePass: true, midSeason: true });
  assert.equal(result.passed, true);
  assert.equal(player.stage, "sangmu");
  assert.equal(getPlayerTeam(state.league).clubId, "sangmu_phoenix");
  assert.ok(Object.values(player.seasonStats).every(value => value === 0));
  assert.equal(player.careerStats.h, 15);
  assert.equal(player.careerHistory.find(record => record.clubId === oldClub).teamRecord.w, 12);
  assert.equal(player.bankedPartialFaDays, 72);
  assert.equal(player.age, 23);
  assert.equal(state.gameDate.year, startYear + 1);

  Object.assign(player.seasonStats, { games: 80, h: 50 });
  advanceToNextSeason();
  assert.equal(player.age, 24);
  assert.equal(player.careerHistory.at(-1).stage, "sangmu");
  assert.equal(player.careerHistory.at(-1).stats.h, 50);
  assert.equal(player.careerStats.h, 65);
  assert.equal(player.bankedPartialFaDays, 72);
  assert.equal(transitionAfterSeason().discharged, true);
  assert.equal(player.clubId, oldClub);
  assert.equal(state.gameDate.year, startYear + 2);
}

// 4. The opening-day snapshot may hold display names from a different locale.
{
  const player = startCareer("high", "ko");
  const { clubId, teamName } = player;
  setLocale("en");
  assert.equal(replaySeasonFromSnapshot().ok, true);
  const team = getPlayerTeam(state.league);
  assert.equal(team?.clubId, clubId);
  assert.equal(state.player.teamName, team.name);
  assert.notEqual(team.name, teamName);
}

// 5. The eligibility preview includes this year's days and leaves the actual bank untouched.
for (const enteredViaUniv of [false, true]) {
  const player = startCareer();
  Object.assign(player, {
    enteredViaUniv,
    contract: { yearsLeft: 1, isRookieReserve: true },
    kboQualifiedSeasons: enteredViaUniv ? 6 : 7,
    bankedPartialFaDays: 25,
    isFaEligible: false,
  });
  player.seasonStats.games = 19;
  assert.equal(checkFreeAgency(player), null);
  player.seasonStats.games = 20;
  assert.ok(checkFreeAgency(player));
  assert.equal(player.bankedPartialFaDays, 25);
  assert.equal(player.isFaEligible, false);
  applyFreeAgencyDecision(player, "stay");
  advanceToNextSeason();
  assert.equal(player.kboQualifiedSeasons, enteredViaUniv ? 7 : 8);
  assert.equal(player.kboQualifiedSeasonsSinceLastFa, 0);
  assert.equal(player.contract.yearsLeft, 4);
}

// 6. Repeatable consumables stack once per purchase. Only tracked legacy grants are reversed.
{
  const player = startCareer();
  const buffet = "phil_02_pro1_victory_buffet";
  player.money = 100000;
  player.condition = 70;
  player.stamina = 100;
  player.pitcher.mental = 60;
  player.batter.contact = 60;
  assert.equal(purchaseCareerShopItem(player, buffet).ok, true);
  assert.equal(purchaseCareerShopItem(player, buffet).ok, true);
  assert.equal(purchaseCareerShopItem(player, "gear_01_ash_bat").ok, true);
  assert.equal(player.pitcher.mental, 60);
  assert.equal(getEffectivePitcher(player).mental, 66);
  assert.equal(player.batter.contact, 60);
  assert.equal(getEffectiveBatter(player).contact, 62);

  // Emulate a pre-fix save that applied both buffet grants to the base.
  player.pitcher.mental = 66;
  for (const lease of player.shopItemLeases.filter(lease => lease.itemId === buffet)) {
    lease.appliedPitcher = { mental: 3 };
  }
  assert.equal(getEffectivePitcher(player).mental, 66);
  assert.equal(getEffectivePitcher(player).mental, 66);
  assert.equal(player.pitcher.mental, 60);

  advanceToNextSeason();
  assert.equal(player.ownedShopItems.includes(buffet), false);
  assert.equal(getEffectivePitcher(player).mental, 60);
  assert.equal(getEffectiveBatter(player).contact, 62);
}

// 7. A quota retry trims only display data and reloads the gameplay state.
{
  const player = startCareer();
  player.tournamentHistory = Array.from({ length: 35 }, (_, i) => ({ year: 2000 + i }));
  const pending = {
    pendingClutch: { scenario: { id: "late-game" } },
    pendingDilemma: { event: { id: "tough-choice" } },
    pendingMentor: { event: { id: "advice" } },
    pendingGearRebuy: [{ itemId: "gear_01_ash_bat" }],
    pendingFinal: { status: "ready" },
    pendingPostseason: { round: "ks" },
    pendingEvents: [{ key: "all-star" }],
    seasonStartSnapshot: structuredClone(state.seasonStartSnapshot),
  };
  Object.assign(state, pending, {
    log: [{ msg: "score" }],
    mediaFeed: [{ headline: "news" }],
    lastPitchTelemetry: { pitchType: "slider" },
  });
  const originalSetItem = localStorage.setItem;
  const originalError = console.error;
  const originalWarn = console.warn;
  let writes = 0;
  localStorage.setItem = (key, value) => {
    if (++writes === 1) throw new DOMException("test quota limit", "QuotaExceededError");
    originalSetItem(key, value);
  };
  console.error = console.warn = () => {};
  try {
    assert.equal(saveGame(), true);
  } finally {
    localStorage.setItem = originalSetItem;
    console.error = originalError;
    console.warn = originalWarn;
  }
  assert.equal(writes, 2);
  assert.equal(state.log.length, 1);
  assert.equal(state.mediaFeed.length, 1);
  resetState();
  assert.equal(loadGame(), true);
  for (const key of Object.keys(pending)) assert.deepEqual(state[key], pending[key]);
  assert.equal(state.player.tournamentHistory.length, 35);
  assert.deepEqual(state.log, []);
  assert.deepEqual(state.mediaFeed, []);
  assert.equal(state.lastPitchTelemetry, null);
}

// 8. Exercise both regulation and extra-inning walk-offs, including a three-run homer.
for (const fixture of [
  { seed: 466, inning: 9, type: "SF", runs: 1, margin: 1 },
  { seed: 333, inning: 10, type: "SF", runs: 1, margin: 1 },
  { seed: 1133, inning: 10, type: "HR", runs: 3, margin: 2 },
]) {
  const player = startCareer();
  for (const stat of BATTER_STATS) player.batter[stat] = 125;
  if (fixture.type === "HR") player.batter.power = 160;
  const league = state.league;
  const game = { home: getPlayerTeam(league).id, away: otherTeam().id };
  const result = withSeed(fixture.seed, () => simulateGame(league, game, player, { forcedRoles: { bat: true } }));
  const lastEvent = result.mainPlayer.events.at(-1);
  assert.equal(lastEvent.walkoff, true);
  assert.equal(lastEvent.inning, fixture.inning);
  assert.equal(lastEvent.type, fixture.type);
  assert.equal(lastEvent.runsScored, fixture.runs);
  assert.equal(result.home.innings.length, fixture.inning);
  assert.equal(result.home.score - result.away.score, fixture.margin);
}

// 9, 10, 12. The same close game can trigger a clutch before the last week only.
// The HS breaking cap still appears, and only pitchers who played lose their rest.
for (const isLastWeek of [false, true]) {
  const player = startCareer("high", "ko");
  const { league, season } = state;
  const home = getPlayerTeam(league);
  const away = otherTeam();
  season.weekIndex = 2;
  season.dayIndex = 5;
  league.weeksPerSeason = isLastWeek ? 3 : 4;
  league.schedule[2] = [{ home: home.id, away: away.id }];
  player.pitcher.breaking = 150;
  const result = withSeed(34, endWeek).results[0];
  assert.ok(Math.abs(result.home.score - result.away.score) <= 2);
  assert.equal(season.finished, isLastWeek);
  assert.equal(Boolean(state.pendingClutch), !isLastWeek);
  assert.equal(season.statCapAlert.stat, "breaking");
  assert.match(season.statCapAlert.message, /변화구/);
  const participants = new Set(result.usedNpcPitcherIds);
  assert.ok(participants.size > 0);
  for (const team of league.teams) {
    for (const pitcher of team.roster.filter(npc => npc.role === "pitcher")) {
      assert.equal(pitcher.gamesSinceLastPitch === 0, participants.has(pitcher.id));
    }
  }
}

// 11. Both the full and player-card label resolve in each locale.
for (const [locale, label, short] of [["ko", "상무", "상무"], ["en", "Sangmu", "SNG"]]) {
  setLocale(locale);
  assert.equal(t("stage.sangmu"), label);
  assert.equal(t("stageShort.sangmu"), short);
}

console.log("M12_SYSTEM_FIXES_PASS");
