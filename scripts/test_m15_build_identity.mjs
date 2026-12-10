import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();
const random = Math.random;

const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { state } = await import("../src/state.js");
const { clampStatsToDirection, pickAutoAction } = await import("../src/systems/autoTrain.js");
const { startHighSchoolCareer } = await import("../src/systems/career.js");
const { applyFinalReward } = await import("../src/systems/finals.js");
const { computeHallOfFameScore } = await import("../src/systems/hallOfFame.js");
const { OFFSEASON_CATEGORIES, EVENTS, applyCategoryAndPickEvent, applyEventChoice } = await import("../src/systems/offseason.js");
const { createPlayer } = await import("../src/systems/player.js");
const { applyRoundReward } = await import("../src/systems/postseason.js");
const { advanceOneDay, createGameDate } = await import("../src/systems/tick.js");

const total = stats => +Object.values(stats).reduce((sum, value) => sum + value, 0).toFixed(1);

function makeBatter() {
  const player = createPlayer({ name: "Build Identity", talent: "power", archetype: "slugger" });
  player.batter = { contact: 69, power: 85, eye: 45, speed: 62, defense: 60 };
  return player;
}

// A 40-point gap gets only the excess transferred, with no change to the group's total.
const balanced = makeBatter();
const originalTotal = total(balanced.batter);
const originalPitching = { ...balanced.pitcher };
clampStatsToDirection(balanced, "batter_balance");
assert.equal(+(balanced.batter.power - balanced.batter.eye).toFixed(2), 39.5);
for (let week = 1; week < 30; week++) clampStatsToDirection(balanced, "batter_balance");
assert.equal(+(balanced.batter.power - balanced.batter.eye).toFixed(2), 25);
assert.equal(total(balanced.batter), originalTotal);
assert.deepEqual(balanced.pitcher, originalPitching);
const withinBand = { ...balanced.batter };
clampStatsToDirection(balanced, "batter_balance");
assert.deepEqual(balanced.batter, withinBand);
try {
  Math.random = () => 0.62;
  assert.equal(pickAutoAction("batter_balance", makeBatter()).stat, "eye");
  assert.equal(pickAutoAction("batter_balance", balanced).stat, "speed");
} finally {
  Math.random = random;
}


// Use the usual training and weekend simulation for an entire deterministic season.
let seed = 15;
Math.random = () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
let seasonGap;
try {
  state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
  state.player = makeBatter();
  startHighSchoolCareer(state.player.name, "power", null);
  state.gameDate = createGameDate();
  state.autoMode = "batter_balance";
  const { batter } = state.player;
  const gap = () => Math.max(...Object.values(batter)) - Math.min(...Object.values(batter));
  assert.equal(gap(), 40);
  for (let day = 0; !state.season.finished && day < 400; day++) {
    advanceOneDay();
    state.pendingClutch = null;
  }
  assert.equal(state.season.finished, true);
  assert.ok(state.player.seasonStats.games > 0);
  seasonGap = +gap().toFixed(2);
  // 24.9: allow float drift from weekly 0.25-pt redistribution steps
  assert.ok(seasonGap >= 24.9, `Season ended with a ${seasonGap}-point gap`);
} finally {
  Math.random = random;
}

// Exercise win, MVP and runner-up paths, including the legacy mental-only bonuses.
const final = {
  home: { team: { name: "Home", isPlayerTeam: true }, score: 4 },
  away: { team: { name: "Away" }, score: 2 },
  winner: "Home",
  mainPlayer: { roles: { bat: true }, batterBox: { pa: 4, h: 2 } },
};
const batter = makeBatter();
const pitcherBefore = { ...batter.pitcher };
const battingBefore = total(batter.batter);
state.player = batter;
state.autoMode = "two_way"; // 훈련 설정이 전문 타자 보상을 바꾸지 않는다.
assert.equal(applyFinalReward(batter, final).mvp, true);
assert.deepEqual(batter.pitcher, pitcherBefore);
assert.equal(total(batter.batter) - battingBefore, 35);
const runnerBefore = total(batter.batter);
assert.equal(applyFinalReward(batter, { ...final, winner: "Away" }).won, false);
assert.deepEqual(batter.pitcher, pitcherBefore);
assert.equal(total(batter.batter) - runnerBefore, 5);

batter.stage = "pro1";
const roundBefore = total(batter.batter);
applyRoundReward(batter, "wc", true);
assert.deepEqual(batter.pitcher, pitcherBefore);
assert.equal(total(batter.batter) - roundBefore, 10);

const pitcher = createPlayer({ name: "Pitcher", talent: "fireball" });
const pitcherBatting = { ...pitcher.batter };
const beforePitcherReward = total(pitcher.pitcher);
applyRoundReward(pitcher, "wc", true);
assert.deepEqual(pitcher.batter, pitcherBatting);
assert.equal(total(pitcher.pitcher) - beforePitcherReward, 10);

const twoWay = createPlayer({ name: "Two-way", talent: "all_round", archetype: "two_way" });
const twoWayBatting = total(twoWay.batter);
const twoWayPitching = total(twoWay.pitcher);
applyRoundReward(twoWay, "wc", true);
assert.equal(total(twoWay.batter) - twoWayBatting, 5);
assert.equal(total(twoWay.pitcher) - twoWayPitching, 5);
const twoWayIntense = applyCategoryAndPickEvent(twoWay, "intense").baseChanges;
assert.equal(twoWayIntense.length, 4);
for (const group of ["batter", "pitcher"]) {
  assert.deepEqual(twoWayIntense.filter(change => change.group === group).map(change => change.delta), [0.75, 0.75]);
}


const intense = makeBatter();
const intensePitching = { ...intense.pitcher };
assert.deepEqual(applyCategoryAndPickEvent(intense, "intense").baseChanges, [
  { group: "batter", stat: "eye", delta: 1.5 },
  { group: "batter", stat: "defense", delta: 1.5 },
]);
assert.deepEqual(intense.pitcher, intensePitching);
assert.deepEqual(applyCategoryAndPickEvent(intense, "rest").baseChanges, [
  { group: "batter", stat: "speed", delta: 3 },
  { group: "batter", stat: "eye", delta: 3 },
]);

for (const category of Object.keys(OFFSEASON_CATEGORIES)) {
  const player = makeBatter();
  const before = { ...player.pitcher };
  applyCategoryAndPickEvent(player, category);
  assert.deepEqual(player.pitcher, before, category);
}
try {
  // 부상 후유증 굴림을 고정하고 이벤트 자체의 능력치 보상을 검사한다.
  Math.random = () => 0.95;
  for (const eventKey of Object.keys(EVENTS)) {
    for (const outcome of ["great", "ok", "bad"]) {
      const player = makeBatter();
      const before = { ...player.pitcher };
      applyEventChoice(player, eventKey, outcome);
      assert.deepEqual(player.pitcher, before, `${eventKey} ${outcome}`);
    }
  }
} finally {
  Math.random = random;
}

const specialist = computeHallOfFameScore({ careerStats: { h: 2400, hr: 540, rbi: 2100 } });
const mediocreTwoWay = computeHallOfFameScore({ careerStats: { h: 1800, hr: 300, w: 160, pK: 1000 } });
assert.equal(specialist.total, 302);
assert.equal(mediocreTwoWay.total, 236);
assert.ok(specialist.total > mediocreTwoWay.total);
assert.equal(total(mediocreTwoWay.breakdown), mediocreTwoWay.total);

console.log(`M15_BUILD_IDENTITY_PASS seasonGap=40→${seasonGap} hof=${specialist.total}:${mediocreTwoWay.total}`);
