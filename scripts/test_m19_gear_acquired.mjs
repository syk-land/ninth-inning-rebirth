import assert from "node:assert/strict";
import { installTestGlobals } from "./_test_env.mjs";
import { resetState, state } from "../src/state.js";
import { evaluateMetaAchievements } from "../src/systems/achievements.js";
import { drainGearAcquired, enqueueGearAcquired, peekGearAcquired } from "../src/systems/gearAcquired.js";

installTestGlobals();

function startRun(stats) {
  resetState();
  state.regression = { unlockedItems: [], trophyGear: [], loadout: {} };
  state.player = { seasonStats: stats };
}

// Trophies unlocked together share one pending batch and are immediately equipped.
{
  startRun({ hr: 30, w: 15 });
  const unlocked = evaluateMetaAchievements();
  const trophies = unlocked.map((achievement) => achievement.trophy);
  const trophyIds = ["TROPHY_30HR_BAT", "TROPHY_15W_BALL"];
  assert.deepEqual(trophies.map((trophy) => trophy.id), trophyIds);
  assert.deepEqual(peekGearAcquired(), trophies);
  assert.deepEqual(state.regression.trophyGear, trophyIds);
  assert.equal(state.regression.equippedGear.bat, trophyIds[0]);
  assert.equal(state.regression.equippedGear.accessory, trophyIds[1]);
  assert.equal(state.pendingToasts.length, 0);
  assert.equal(state.log.length, 2);

  assert.deepEqual(evaluateMetaAchievements(), []);
  enqueueGearAcquired(trophies[0]);
  assert.deepEqual(peekGearAcquired(), trophies);
  assert.deepEqual(drainGearAcquired(), trophies);
  assert.deepEqual(peekGearAcquired(), []);
  assert.deepEqual(evaluateMetaAchievements(), []);
  assert.deepEqual(drainGearAcquired(), []);
}

// Silent evaluation still grants the trophy without queueing a notification.
{
  startRun({ hr: 30 });
  const unlocked = evaluateMetaAchievements(state.regression, state.player, null, { silent: true });
  assert.equal(unlocked[0].trophy.id, "TROPHY_30HR_BAT");
  assert.equal(state.regression.equippedGear.bat, "TROPHY_30HR_BAT");
  assert.deepEqual(peekGearAcquired(), []);
  assert.deepEqual(evaluateMetaAchievements(), []);
  assert.deepEqual(peekGearAcquired(), []);
}

console.log("test_m19_gear_acquired: ok");
