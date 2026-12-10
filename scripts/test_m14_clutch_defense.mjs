import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();
const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { loadGame, resetState, saveGame, state } = await import("../src/state.js");
const { captureSeasonStartSnapshot, replaySeasonFromSnapshot } = await import("../src/systems/career.js");
const { createPlayer } = await import("../src/systems/player.js");
const { simulateGame } = await import("../src/systems/simulator.js");
const { createGameDate } = await import("../src/systems/tick.js");
const { createSeason, doDailyAction, endWeek, resolvePendingClutch } = await import("../src/systems/week.js");
const { ensureRunRivals } = await import("../src/systems/rivals.js");
const db = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
const game = { home: 1, away: 2 };

function withSeed(seed, run) {
  const previousRandom = Math.random;
  Math.random = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  try {
    return run();
  } finally {
    Math.random = previousRandom;
  }
}

function roster(teamId, defense = 83) {
  const positions = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];
  const batters = positions.map((pos, i) => ({
    id: teamId * 100 + i,
    name: `Fielder ${i}`,
    role: "batter",
    pos,
    batter: { contact: 70, power: 70, eye: 70, speed: 65, defense },
  }));
  const pitchers = ["SP", "RP"].map((pos, i) => ({
    id: teamId * 100 + 20 + i,
    name: `Pitcher ${i}`,
    role: "pitcher",
    pos,
    pitcher: { velocity: 72, control: 72, breaking: 72, stamina: 85, mental: 72 },
  }));
  return [...batters, ...pitchers];
}

function leagueFixture({ teamDefense = 83, weeksPerSeason = 4 } = {}) {
  return {
    stage: "high",
    weeksPerSeason,
    gamesPerWeek: 1,
    schedule: Array.from({ length: weeksPerSeason }, () => [game]),
    teams: [1, 2].map(id => ({
      id,
      name: id === 1 ? "Home Club" : "Visiting Club",
      isPlayerTeam: id === 1,
      record: { w: 0, l: 0, t: 0 },
      strength: 60,
      roster: roster(id, id === 2 ? teamDefense : 83),
    })),
  };
}

function playerFixture(role) {
  const player = createPlayer({ name: "Clutch Tester", talent: "contact" });
  player.batter = { contact: 82, power: 78, eye: 78, speed: 72, defense: 85 };
  player.pitcher = role === "pitcher"
    ? { velocity: 78, control: 78, breaking: 78, stamina: 150, mental: 78 }
    : { velocity: 20, control: 20, breaking: 20, stamina: 20, mental: 20 };
  return player;
}

state.masterDb = db;
const rivals = withSeed(90, () => ensureRunRivals(state));
function setUpWeek(role, seed, finalWeek = false) {
  return withSeed(seed, () => {
    resetState();
    Object.assign(state, {
      masterDb: db,
      rivals,
      player: playerFixture(role),
      league: leagueFixture({ weeksPerSeason: finalWeek ? 3 : 4 }),
      season: createSeason("high"),
      gameDate: createGameDate(),
      locale: "ko",
    });
    captureSeasonStartSnapshot();
    state.season.weekIndex = 2;
    state.season.dayIndex = 5;
    assert.equal(endWeek().ok, true);
    return state.pendingClutch?.scenario.role === role;
  });
}

function findClutchSeed(role) {
  for (let seed = 1; seed <= 400; seed++) {
    if (setUpWeek(role, seed)) return seed;
  }
  assert.fail(`No seeded weekly ${role} clutch was generated`);
}

function checkResult(won) {
  const [home, away] = state.league.teams;
  assert.deepEqual(home.record, { w: Number(won), l: Number(!won), t: 0 });
  assert.deepEqual(away.record, { w: Number(!won), l: Number(won), t: 0 });
  const result = state.season.weekResults[0];
  assert.ok(!result.pending);
  assert.equal(result.winner, won ? home.name : away.name);
  assert.equal(result.home.score > result.away.score, won);
  for (const side of [result.home, result.away]) {
    assert.equal(side.innings.reduce((total, runs) => total + (runs ?? 0), 0), side.score);
  }
  assert.equal(state.player.seasonStats.games, 1);
  assert.equal(state.pendingClutch, null);
  assert.match(state.mediaFeed[0].headline, won ? /팀 승리/ : /패배/);
  assert.equal(state.mediaFeed[0].headline, state.log[0].msg);
}

const batterSeed = findClutchSeed("batter");
const checkpoint = structuredClone(state.season.weekResults[0]);
const pending = structuredClone(state.pendingClutch);
assert.equal(checkpoint.pending, true);
assert.equal(checkpoint.clutch.scoreDiff, -1);
assert.ok(checkpoint.clutch.inning >= 9);
assert.deepEqual(pending.game, { weekIndex: 2, gameIndex: 0, home: 1, away: 2 });
assert.deepEqual(pending.scenario.runners, checkpoint.clutch.runners);
assert.deepEqual(state.league.teams.map(team => team.record), [{ w: 0, l: 0, t: 0 }, { w: 0, l: 0, t: 0 }]);
assert.equal(state.player.seasonStats.pa, 0);
assert.equal(doDailyAction("rest").reason, "clutchPending");
assert.equal(endWeek().reason, "clutchPending");
assert.equal(saveGame(), true);
resetState();
assert.equal(loadGame(), true);
assert.deepEqual(state.pendingClutch, pending);
assert.deepEqual(state.season.weekResults[0], JSON.parse(JSON.stringify(checkpoint)));
assert.equal(resolvePendingClutch("1B", { live: true }).won, true);
checkResult(true);
const direct = structuredClone(state.player.seasonStats);
const directLine = structuredClone(state.season.weekResults[0]);
assert.equal(direct.pa, checkpoint.mainPlayer.batterBox.pa + 1);
assert.equal(direct.h, checkpoint.mainPlayer.batterBox.h + 1);
assert.equal(direct.rbi, directLine.mainPlayer.batterBox.rbi);
assert.equal(resolvePendingClutch("HR"), null);
assert.deepEqual(state.player.seasonStats, direct);

assert.equal(setUpWeek("batter", batterSeed), true);
assert.equal(resolvePendingClutch(null, { skipped: true, live: true, rng: () => 0 }).outcomeType, "1B");
checkResult(true);
assert.deepEqual(state.player.seasonStats, direct);
assert.deepEqual(state.season.weekResults[0], directLine);

assert.equal(setUpWeek("batter", batterSeed), true);
assert.equal(resolvePendingClutch("K").won, false);
checkResult(false);
assert.equal(state.player.seasonStats.k, checkpoint.mainPlayer.batterBox.k + 1);
assert.equal(state.player.seasonStats.h, checkpoint.mainPlayer.batterBox.h);
assert.equal(state.season.weekResults[0].home.score, checkpoint.home.score);

const pitcherSeed = findClutchSeed("pitcher");
const pitchCheckpoint = structuredClone(state.season.weekResults[0].mainPlayer.pitcherBox);
assert.equal(resolvePendingClutch("SV_K").won, true);
checkResult(true);
assert.equal(state.player.seasonStats.pK, pitchCheckpoint.pK + 1);
assert.equal(state.player.seasonStats.ipOuts, pitchCheckpoint.ipOuts + 1);
assert.equal(state.player.seasonStats.w + state.player.seasonStats.sv, 1);

assert.equal(setUpWeek("pitcher", pitcherSeed), true);
assert.equal(resolvePendingClutch("BS_HR").won, false);
checkResult(false);
assert.equal(state.player.seasonStats.pHR, pitchCheckpoint.pHR + 1);
assert.equal(state.player.seasonStats.l, 1);

assert.equal(setUpWeek("batter", batterSeed, true), false);
assert.equal(state.pendingClutch, null);
assert.ok(state.season.finished);
assert.equal(state.league.teams[0].record.w + state.league.teams[0].record.l + state.league.teams[0].record.t, 1);

assert.equal(setUpWeek("batter", batterSeed), true);
assert.equal(replaySeasonFromSnapshot().ok, true);
assert.equal(state.pendingClutch, null);
assert.deepEqual(state.season.weekResults, []);
assert.equal(state.player.seasonStats.pa, 0);
assert.ok(state.league.teams.every(team => team.record.w + team.record.l + team.record.t === 0));

function measureBabip(teamDefense) {
  return withSeed(2901, () => {
    const league = leagueFixture({ teamDefense });
    const player = playerFixture("batter");
    let hits = 0;
    let ballsInPlay = 0;
    for (let i = 0; i < 2000; i++) {
      const { mainPlayer } = simulateGame(league, game, player, { forcedRoles: { bat: true, pitch: false } });
      const { h, hr, ab, k, sf } = mainPlayer.batterBox;
      hits += h - hr;
      ballsInPlay += ab - k - hr + sf;
      for (const team of league.teams) {
        for (const npc of team.roster) npc.injury = null;
      }
    }
    return hits / ballsInPlay;
  });
}

const lowDefense = measureBabip(30);
const highDefense = measureBabip(140);
assert.ok(highDefense < lowDefense - 0.02, `Opponent BABIP low DEF ${lowDefense}, high DEF ${highDefense}`);
console.log(`Opponent BABIP (2,000 games each): low DEF ${lowDefense.toFixed(3)}, high DEF ${highDefense.toFixed(3)}`);
console.log("M14_CLUTCH_DEFENSE_PASS");
