import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();

const { ensureMasterDb, instantiateNamedPlayersForNewRun } = await import("../src/data/dataLoader.js");
const { getTeamPool, getStageInfo, getClubById } = await import("../src/data/teams.js");
const { createPlayer, getPlayerStatCap } = await import("../src/systems/player.js");
const {
  resolveKboDraftOffer,
  getMLBOffers,
  determineMLBStartStage,
  updateClubStrengthByContribution,
  checkPromotion,
} = await import("../src/systems/career.js");
const { createLeague } = await import("../src/systems/league.js");
const { getNpcStatCap } = await import("../src/systems/npc.js");
const { state, resetState } = await import("../src/state.js");
const { runTierMonteCarlo } = await import("./balance_ci.mjs");

resetState();
const db = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
state.masterDb = db;
state.locale = "ko";

// 1. 66 homage clubs + sangmu stage support
assert.equal(getTeamPool("high", "ko").length, 16);
assert.equal(getTeamPool("univ", "ko").length, 8);
assert.equal(getTeamPool("pro1", "ko").length, 10);
assert.equal(getTeamPool("pro2", "ko").length, 10);
assert.equal(getTeamPool("sangmu", "ko").length, 10);
assert.equal(getTeamPool("mlb", "ko").length, 30);
assert.equal(getClubById("sangmu_phoenix").nameKo, "문경 상무 피닉스");
assert.equal(getNpcStatCap("sangmu"), 175);
assert.ok(getStageInfo("sangmu", "ko"));

const pSangmu = createPlayer({ name: "Test", talent: "power", favoriteClubId: "kbo_busan", jerseyNumber: 17 });
pSangmu.stage = "sangmu";
assert.equal(getPlayerStatCap(pSangmu), 225);
assert.equal(pSangmu.favoriteClubId, "kbo_busan");
assert.equal(pSangmu.jerseyNumber, 17);

// 2. Reverse-order draft: #1 overall pick goes to weakest team when favorite club isn't overriding
const kboPool = getTeamPool("pro1", "ko");
const weakestClub = [...kboPool].sort((a, b) => a.strength - b.strength)[0];
const pDraft = createPlayer({ name: "Prospect", talent: "all_round", favoriteClubId: "kbo_gwangju" });
const draftRes = resolveKboDraftOffer({
  player: pDraft,
  playerScore: 146,
  favoriteClubId: "kbo_gwangju",
  rng: () => 0.99, // skip random favorite priority override so pure draft order triggers
});
assert.equal(draftRes.picked, true);
assert.equal(draftRes.round, 1);
assert.equal(draftRes.clubId, weakestClub.clubId);
assert.equal(draftRes.developmentalOffer.clubId, "kbo_gwangju");
assert.equal(draftRes.developmentalOffer.status, "developmental");

// Undrafted player gets developmental walk-on option at favoriteClubId
const undraftedRes = resolveKboDraftOffer({
  player: pDraft,
  playerScore: 60,
  favoriteClubId: "kbo_daejeon",
  rng: () => 0.5,
});
assert.equal(undraftedRes.picked, false);
assert.equal(undraftedRes.developmentalOffer.clubId, "kbo_daejeon");

// 3. Multi-run promotion & MLB direct-entry guard (Run 1 pro1 score ~170 cannot jump straight to MLB majors)
const kboPro = createPlayer({ name: "Slugger", talent: "power" });
kboPro.stage = "pro1";
for (const k of Object.keys(kboPro.batter)) kboPro.batter[k] = 150; // rating ~ 166
assert.equal(getMLBOffers(kboPro).length, 0); // cannot jump out of KBO without 7+ seasons or super-run score
assert.notEqual(determineMLBStartStage(170), "mlb");

// Wait: in high/pro2 checkPromotion
kboPro.stage = "pro2";
for (const k of Object.keys(kboPro.batter)) kboPro.batter[k] = 100; // below new 138 threshold
assert.equal(checkPromotion(kboPro), null);

// 4. Underdog co-growth boosts club strength + named players injected without dummy names
pSangmu.clubId = "kbo_busan";
const beforeBusan = getClubById("kbo_busan").baseStrength;
const boosted = updateClubStrengthByContribution("kbo_busan", 5.5, pSangmu);
assert.ok(boosted > beforeBusan);

state.rivals = instantiateNamedPlayersForNewRun(db);
const lg = createLeague("pro2", "부산 타이탄즈", { player: pSangmu });
const busanTeam = lg.teams.find((tm) => tm.clubId === "kbo_busan");
assert.ok(busanTeam.strength >= boosted);
assert.equal(busanTeam.roster.some((r) => /-2nd-/.test(r.name)), false);
assert.equal(lg.teams.some((tm) => tm.roster.some((r) => r.isNamedRival)), true);

// 5. 10,000-career balance gate check
const bands = {
  1: { hsChamp: [15, 26], kboPro1: [75, 85], kboWin: [20, 35], agExempt: [10, 15], mlbEntry: [4, 10], mlbReg: [0, 2.9], wsHof: [0, 0.2] },
  2: { hsChamp: [45, 56], kboPro1: [90, 100], kboWin: [50, 65], agExempt: [30, 40], mlbEntry: [40, 55], mlbReg: [20, 30], wsHof: [5, 10] },
  3: { hsChamp: [70, 100], kboPro1: [95, 100], kboWin: [75, 100], agExempt: [55, 100], mlbEntry: [75, 100], mlbReg: [50, 65], wsHof: [25, 35] },
  5: { hsChamp: [90, 100], kboPro1: [99, 100], kboWin: [90, 100], agExempt: [75, 100], mlbEntry: [90, 100], mlbReg: [85, 100], wsHof: [60, 75] },
};
for (const tier of [1, 2, 3, 5]) {
  const actual = runTierMonteCarlo(tier, 2500);
  for (const [k, [lo, hi]] of Object.entries(bands[tier])) {
    assert.ok(actual[k] >= lo && actual[k] <= hi, `Tier ${tier} ${k}=${actual[k]} outside [${lo}, ${hi}]`);
  }
}

console.log("M2_BALANCE_TEST_PASS");
