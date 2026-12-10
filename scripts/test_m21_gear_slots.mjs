import assert from "node:assert/strict";
import { installTestGlobals } from "./_test_env.mjs";
import { GEAR_SLOTS, getGearSlot } from "../src/data/gearSlots.js";
import { TOURNAMENT_GEAR_ACHIEVEMENTS } from "../src/data/tournamentGear.js";
import { resetState, state } from "../src/state.js";
import {
  evaluateMetaAchievements, getActiveTrophyGearList, getAllTrophyGearDefs, getTrophyGearBonuses,
} from "../src/systems/achievements.js";
import { getEquippedShopBonuses } from "../src/systems/economy.js";
import {
  consumeLoadoutForCharacter, defaultRegressionMeta, loadRegressionMeta, REGRESSION_KEY, setEquippedGear,
} from "../src/systems/regression.js";

installTestGlobals();

const trophies = getAllTrophyGearDefs();
const allIds = trophies.map(({ id }) => id);
const recordSlots = {
  TROPHY_30HR_BAT: "bat",
  TROPHY_200W_GLOVE: "glove",
  TROPHY_15W_BALL: "accessory",
  TROPHY_300HR_PLATE: "accessory",
  TROPHY_MLB_PASS: "accessory",
  TROPHY_TRIPLE_CROWN: "accessory",
  TROPHY_HOF_RING: "accessory",
};

assert.equal(trophies.length, 26);
assert.equal(new Set(allIds).size, 26);
assert.deepEqual(new Set(trophies.map(getGearSlot)), new Set(GEAR_SLOTS));
for (const { trophy } of TOURNAMENT_GEAR_ACHIEVEMENTS) {
  assert.equal(getGearSlot(trophy), trophy.gearType);
}
for (const [id, slot] of Object.entries(recordSlots)) {
  assert.equal(getGearSlot(trophies.find((trophy) => trophy.id === id)), slot);
}

// Version 2 saves predating the equipment map migrate even if a weaker item was selected.
{
  localStorage.setItem(REGRESSION_KEY, JSON.stringify({
    schemaVersion: 2,
    trophyGear: allIds,
    loadout: { carryoverGear: "TROPHY_HS_EMART" },
  }));
  const meta = loadRegressionMeta();
  assert.deepEqual(meta.equippedGear, {
    bat: "TROPHY_MLB_WS",
    glove: "TROPHY_MLB_CS",
    cleats: "TROPHY_MLB_WC",
    helmet: "TROPHY_MLB_DS",
    uniform: "TROPHY_NPB_JS",
    accessory: "TROPHY_HOF_RING",
  });
  assert.ok(!("carryoverGear" in meta.loadout));
  assert.equal(getActiveTrophyGearList({ activeGearIds: allIds }, meta).length, GEAR_SLOTS.length);
}

// Existing maps retain empty slots and discard unowned IDs, wrong slots and unknown slots.
{
  localStorage.setItem(REGRESSION_KEY, JSON.stringify({
    trophyGear: ["TROPHY_30HR_BAT", "TROPHY_15W_BALL", "TROPHY_200W_GLOVE"],
    equippedGear: {
      bat: "TROPHY_30HR_BAT",
      glove: "TROPHY_15W_BALL",
      helmet: "TROPHY_MLB_DS",
      accessory: null,
      extra: "TROPHY_200W_GLOVE",
    },
  }));
  const meta = loadRegressionMeta();
  assert.deepEqual(meta.equippedGear, {
    ...defaultRegressionMeta().equippedGear,
    bat: "TROPHY_30HR_BAT",
  });
  assert.deepEqual(getTrophyGearBonuses(meta), { powerBonus: 3 });
}

// Replacing or clearing a slot is permanent across reload and character creation.
{
  resetState();
  state.regression = defaultRegressionMeta();
  state.regression.trophyGear.push("TROPHY_HS_EMART", "TROPHY_15W_BALL");
  state.regression.equippedGear.bat = "TROPHY_HS_EMART";
  state.player = { seasonStats: { hr: 30 } };
  evaluateMetaAchievements();
  assert.ok(state.regression.trophyGear.includes("TROPHY_30HR_BAT"));
  assert.equal(state.regression.equippedGear.bat, "TROPHY_HS_EMART");

  state.player.seasonStats.hr = 300;
  evaluateMetaAchievements();
  assert.equal(state.regression.equippedGear.accessory, "TROPHY_300HR_PLATE");

  assert.deepEqual(setEquippedGear("bat", "TROPHY_30HR_BAT"), { ok: true });
  assert.deepEqual(setEquippedGear("bat", "TROPHY_MLB_WS"), { ok: false, reason: "not_owned" });
  assert.deepEqual(setEquippedGear("bat", "TROPHY_15W_BALL"), { ok: false, reason: "wrong_slot" });
  assert.deepEqual(setEquippedGear("extra", null), { ok: false, reason: "invalid_slot" });

  const totals = { powerBonus: 7, contactBonus: 2 };
  assert.deepEqual(getTrophyGearBonuses(), totals);
  const applied = getEquippedShopBonuses(state.player);
  assert.equal(applied.powerBonus, totals.powerBonus);
  assert.equal(applied.contactBonus, totals.contactBonus);
  assert.equal(applied.eyeBonus, 0);

  consumeLoadoutForCharacter();
  assert.equal(loadRegressionMeta().equippedGear.bat, "TROPHY_30HR_BAT");
  assert.deepEqual(setEquippedGear("bat", null), { ok: true });
  assert.equal(loadRegressionMeta().equippedGear.bat, null);
  assert.equal(getTrophyGearBonuses().powerBonus, 4);
}

console.log("test_m21_gear_slots: ok");
