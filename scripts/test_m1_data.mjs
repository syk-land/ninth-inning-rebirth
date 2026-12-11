import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();

const {
  loadMasterGameDatabase,
  ensureMasterDb,
  getMasterDb,
  localizedField,
  migrateRegressionSaveV1ToV2,
  migrateActiveCareerPlayerState,
} = await import("../src/data/dataLoader.js");
const { loadRegressionMeta, saveRegressionMeta, REGRESSION_KEY } = await import("../src/systems/regression.js");
const { recordNemesisEncounter } = await import("../src/systems/rivals.js");
const { loadGame, state } = await import("../src/state.js");

// 1. Load & cache MasterDB cleanly without node:* imports
const db = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
assert.equal(getMasterDb(), db);
assert.equal(db.clubs.all.length, 66);
assert.equal(db.clubs.npb.length, 12);
assert.equal(db.clubs.intl.length, 5);
assert.equal(db.clubs.byId.size, 83);
assert.equal(db.namedPlayers.all.length, 150);
assert.equal(db.traits.all.length, 70);
assert.equal(db.economy.shopItems.length, 40);
assert.equal(db.events.dilemmas.length, 80);
assert.equal(db.events.clutchScenarios.length, 25);
assert.equal(db.events.mediaTemplates.filter(template => template.eventOnly).length, 50);
assert.equal(db.legacy.legacyMentorEvents.length, 20);
assert.equal(Object.keys(db.visuals.palettesByClubId).length, 83);

// 2. Bilingual localizedField helper
assert.equal(localizedField(db.clubs.byId.get("kbo_busan"), "name", "en"), "Busan Titans");
assert.equal(localizedField(db.clubs.byId.get("kbo_busan"), "name", "ko"), "부산 타이탄즈");

// 3. Direct migration preserves v1 regression balance/totalEarned/runs/legacy traits/relics
const v1Meta = {
  balance: 900,
  totalEarned: 1500,
  runs: 2,
  unlockedItems: ["walkoff_one"],
  favoriteTeamName: "부산 다이노스",
  permanentPurchases: {
    talentSlots: 1,
    statCaps: { contact: 2 },
    ownedTraits: ["clutch", "clutch_hitter_blue"],
    ownedRelics: ["lucky_bat"],
    relicLevels: { lucky_bat: 2 },
  },
  loadout: {
    startingStat: "balanced",
    traits: ["clutch"],
    relics: ["lucky_bat"],
  },
};
localStorage.setItem(REGRESSION_KEY, JSON.stringify(v1Meta));
const migratedMeta = loadRegressionMeta();
assert.equal(migratedMeta.schemaVersion, 2);
// talentSlots: 1 -> 회차 업적 전용 전환으로 300 RP 자동 환불 (900 + 300 = 1200)
assert.equal(migratedMeta.balance, 1200);
assert.equal(migratedMeta.permanentPurchases.talentSlots, 0);
assert.equal(migratedMeta.totalEarned, 1500);
assert.equal(migratedMeta.runs, 2);
assert.deepEqual(migratedMeta.unlockedItems, ["walkoff_one"]);
assert.equal(migratedMeta.favoriteClubId, "kbo_busan");
assert.deepEqual(migratedMeta.permanentPurchases.ownedTraits, ["clutch", "clutch_hitter_blue"]);
assert.deepEqual(migratedMeta.loadout.traits, ["clutch"]);
assert.equal(migratedMeta.permanentPurchases.relicLevels.lucky_bat, 2);
assert.ok(migratedMeta.nemesisLedger && !Array.isArray(migratedMeta.nemesisLedger) && typeof migratedMeta.nemesisLedger === "object");
assert.equal(typeof migratedMeta.hallOfRecords, "object");

// Verify reloading v2 meta does NOT corrupt statCaps >= 15 and persists nemesisLedger
recordNemesisEncounter({
  meta: migratedMeta,
  rivalId: "np_hs_01_kang_taehoon",
  streakBrokenType: "scoreless",
  streakValue: 12,
  stage: "high",
  year: 2026,
});
migratedMeta.permanentPurchases.statCaps.power = 20;
saveRegressionMeta();
const reloadedV2 = loadRegressionMeta();
assert.equal(reloadedV2.permanentPurchases.statCaps.power, 20);
assert.ok(reloadedV2.nemesisLedger["np_hs_01_kang_taehoon"]);

// 4. Career save loadGame() heals police militaryBranch and resolves homage clubId
const oldSave = {
  saveVersion: 2,
  player: {
    name: "Test Player",
    stage: "police",
    militaryBranch: "police",
    teamName: "대전 이글스",
    kboSeasons: 4,
    batter: { contact: 100, power: 100, eye: 100, speed: 100, defense: 100 },
    pitcher: { velocity: 100, control: 100, breaking: 100, stamina: 100, mental: 100 },
  },
  league: { stage: "pro1", teams: [] },
  season: { stage: "pro1", weekIndex: 1, dayIndex: 0, weekActions: [], weekResults: [], finished: false },
};
localStorage.setItem("ninthinning.save.v1", JSON.stringify(oldSave));
assert.equal(loadGame(), true);
assert.equal(state.player.militaryBranch, "sangmu");
assert.equal(state.player.stage, "sangmu");
assert.equal(state.player.clubId, "kbo_daejeon");
assert.equal(state.player.kboQualifiedSeasons, 4);

const nyEmpiresHealed = migrateActiveCareerPlayerState({ teamName: "브롱크스 엠파이어스", stage: "mlb" });
assert.equal(nyEmpiresHealed.clubId, "mlb_ny_bronx");

// Sanity direct call on loadMasterGameDatabase
const directDb = await loadMasterGameDatabase({ fetchJsonFn: nodeFetchJson });
assert.equal(directDb.clubs.all.length, 66);

console.log("M1_DATA_TEST_PASS");
