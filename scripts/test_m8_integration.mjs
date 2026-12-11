import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();

const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { getClubById } = await import("../src/data/teams.js");
const { state, resetState, resetAllData, saveGame, loadGame, hasSave } = await import("../src/state.js");
const { createPlayer, getPlayerStatCap, getEffectiveBatter, BATTER_STATS, PITCHER_STATS } = await import("../src/systems/player.js");
const { createGameDate, advanceOneDay } = await import("../src/systems/tick.js");
const { advanceToNextSeason } = await import("../src/systems/week.js");
const {
  startHighSchoolCareer,
  transitionAfterSeason,
  kboDraft,
  transitionToStage,
  eligibleCareerPaths,
  checkFreeAgency,
  applyFreeAgencyDecision,
} = await import("../src/systems/career.js");
const { ensureRunRivals } = await import("../src/systems/rivals.js");
const { applyCategoryAndPickEvent, applyEventChoice } = await import("../src/systems/offseason.js");
const { evaluateAnnualSalary, resolveSalaryNegotiation, purchaseCareerShopItem } = await import("../src/systems/economy.js");
const { applyMilitaryService } = await import("../src/systems/military.js");
const { simulateFinal, applyFinalReward } = await import("../src/systems/finals.js");
const {
  checkPostseasonAdvance,
  simulatePostseasonGame,
  applyRoundReward,
  pushPostseasonRecord,
} = await import("../src/systems/postseason.js");
const {
  loadRegressionMeta,
  recordRun,
  addBalance,
  purchasePermanent,
  consumeLoadoutForCharacter,
} = await import("../src/systems/regression.js");
const {
  computeHallOfFameScore,
  inductClubRetiredNumber,
  checkSameNumberSuccession,
  applySameNumberSuccession,
} = await import("../src/systems/hallOfFame.js");
const { loadSettings, setSetting } = await import("../src/systems/settings.js");
const { createSeededRng } = await import("../src/systems/shareAndChallenge.js");

Math.random = createSeededRng("m8-integration");

function assertAllStatsFinite(player, ctxLabel) {
  const cap = getPlayerStatCap(player);
  for (const k of BATTER_STATS) {
    const v = player.batter[k];
    assert.ok(Number.isFinite(v) && v >= 1 && v <= cap + 5, `${ctxLabel} bad batter.${k}=${v}`);
  }
  for (const k of PITCHER_STATS) {
    const v = player.pitcher[k];
    assert.ok(Number.isFinite(v) && v >= 1 && v <= cap + 5, `${ctxLabel} bad pitcher.${k}=${v}`);
  }
}

function runOneFullSeasonTicks({ maxDays = 400, skipClutch = false } = {}) {
  setSetting("skipFinalsModal", skipClutch);
  let days = 0;
  let clutchTriggers = 0;
  while (!state.season.finished && days < maxDays) {
    advanceOneDay();
    if (state.pendingClutch) {
      clutchTriggers++;
      state.pendingClutch = null; // clear as if resolved by modal
    }
    days++;
  }
  assert.equal(state.season.finished, true, `Season did not finish within ${maxDays} days`);
  return { days, clutchTriggers };
}

// ── Integration Test 1: Realistic Browser Season Loop (autoMode = "two_way") & Save/Load ──
resetAllData({ keepLocale: false });
state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
loadSettings();
loadRegressionMeta();
state.locale = "ko";

state.player = createPlayer({
  name: "박준서",
  talent: "all_round",
  hand: "mixed",
  favoriteClubId: "kbo_busan",
  jerseyNumber: 17,
  archetype: "two_way",
});
startHighSchoolCareer("박준서", "all_round", null);
ensureRunRivals(state);
state.gameDate = createGameDate();
state.autoMode = "two_way";
for (const stat of BATTER_STATS) state.player.batter[stat] = 85;

const hs1 = runOneFullSeasonTicks({ skipClutch: false });
assert.equal(state.season.weekIndex, state.league.weeksPerSeason);
assert.ok(state.player.seasonStats.games > 0, "Expected games played in HS Grade 1");
assert.ok(state.mediaFeed.length > 0, "Standout games should generate articles with autoMode set");
assert.ok(state.lastPitchTelemetry != null, "Expected ABS lastPitchTelemetry after game");
assertAllStatsFinite(state.player, "HS Grade 1");

// Save -> Verify payload size -> Reset -> Load roundtrip
assert.equal(saveGame(), true);
assert.equal(hasSave(), true);
const rawSaved = localStorage.getItem("ninthinning.save.v1");
assert.ok(rawSaved && rawSaved.length < 900_000, `Save payload too large: ${rawSaved?.length}`);

const expectedName = state.player.name;
const expectedGames = state.player.seasonStats.games;
const expectedMediaCount = state.mediaFeed.length;
const expectedRivalCount = state.rivals.length;

resetState();
assert.equal(state.player, null);
assert.equal(state.lastPitchTelemetry, null);
assert.equal(loadGame(), true);
assert.equal(state.player.name, expectedName);
assert.equal(state.player.seasonStats.games, expectedGames);
assert.equal(state.mediaFeed.length, expectedMediaCount);
assert.equal(state.rivals.length, expectedRivalCount);

// ── Integration Test 2: Full Multi-Stage Career + Rebirth NewGame+ Loop ──
// Finish Offseason HS Grade 1 -> Grade 2 -> Grade 3
for (let g = 1; g <= 3; g++) {
  if (g > 1) {
    runOneFullSeasonTicks({ skipClutch: true });
  }
  const { eventKey } = applyCategoryAndPickEvent(state.player, "camp");
  if (eventKey) applyEventChoice(state.player, eventKey, "good");
  advanceToNextSeason();
  const tr = transitionAfterSeason();
  if (g < 3) {
    assert.equal(state.player.stage, "high");
    assert.equal(state.player.grade, g + 1);
    assert.equal(state.season.finished, false);
  } else {
    assert.equal(tr.awaitingPath, true, "Expected awaitingPath after HS Grade 3");
  }
}

const paths = eligibleCareerPaths(state.player);
assert.equal(paths.univ, true);
assert.equal(paths.kbo, true);

// Draft into KBO -> force pro2 start then promote -> pro1
const draft = kboDraft(state.player);
transitionToStage(draft.picked ? draft.stage : "pro2", draft.teamName || "부산 타이탄즈", {
  clubId: draft.clubId || "kbo_busan",
  jerseyNumber: state.player.jerseyNumber,
});
assert.ok(state.player.stage === "pro1" || state.player.stage === "pro2");

// Test mid-season Sangmu if in pro2
if (state.player.stage === "pro2") {
  state.player.age = 20;
  const milRes = applyMilitaryService(state.player, "sangmu", { forcePass: true, midSeason: true });
  assert.equal(milRes.passed, true);
  assert.equal(state.player.militaryDone, true);
  assert.equal(state.player.militaryBranch, "sangmu");
  assert.equal(state.player.militaryReturnMonth, 7);
  assert.notEqual(state.player._skipEndOfSeasonCredit, true, "playable mid-season Sangmu must age/advance normally at season end");
  assert.equal(state.player.careerHistory.at(-1)?.stage, "sangmu");
  runOneFullSeasonTicks({ skipClutch: true });
  advanceToNextSeason();
  transitionAfterSeason();
}

// Promote to pro1 for KBO season + Salary + Career Shop + FA + Postseason checks
for (const k of BATTER_STATS) state.player.batter[k] = Math.max(state.player.batter[k], 170);
for (const k of PITCHER_STATS) state.player.pitcher[k] = Math.max(state.player.pitcher[k], 170);
transitionToStage("pro1", getClubById("kbo_busan").nameKo, { clubId: "kbo_busan", jerseyNumber: 17 });
assert.equal(state.player.stage, "pro1");

runOneFullSeasonTicks({ skipClutch: true });

// Salary, Career Shop direct stat & philanthropy wiring
const salEval = evaluateAnnualSalary(state.player);
assert.ok(salEval.recommendedSalary > 0);
const negRes = resolveSalaryNegotiation(state.player, "gentle_smile", salEval.recommendedSalary, () => 0.5);
assert.ok(negRes.agreedSalary > 0);
state.player.money = 100000;
const contactBeforeBuy = state.player.batter.contact;
const effContactBeforeBuy = getEffectiveBatter(state.player).contact;
const buyRes = purchaseCareerShopItem(state.player, "gear_01_ash_bat");
assert.equal(buyRes.ok, true);
assert.equal(state.player.batter.contact, contactBeforeBuy, "gear_01_ash_bat must not mutate raw batter.contact");
assert.ok(getEffectiveBatter(state.player).contact - effContactBeforeBuy >= 1.9, "gear_01_ash_bat +2 contact must apply once via effective stats");
const philRes = purchaseCareerShopItem(state.player, "phil_07_youth_baseball_scholarship");
assert.equal(philRes.ok, true);

// Univ flag & pro2Seasons tracking check on temporary helper transitions
const savedStage = state.player.stage;
transitionToStage("univ", "서울대학교");
assert.equal(state.player.enteredViaUniv, true, "univ entry should set enteredViaUniv=true");
transitionToStage("pro2", getClubById("kbo_busan").nameKo, { clubId: "kbo_busan", jerseyNumber: 17 });
advanceToNextSeason();
assert.equal(state.player.pro2Seasons, 1, "pro2 season should increment pro2Seasons");
transitionToStage(savedStage, getClubById("kbo_busan").nameKo, { clubId: "kbo_busan", jerseyNumber: 17 });

// Tournament Final & Postseason simulation integration
const oppClub = state.league.teams.find((tm) => !tm.isPlayerTeam);
assert.ok(oppClub);
const finResult = simulateFinal(state.player, state.league, oppClub);
assert.ok(finResult && finResult.winner);
const finReward = applyFinalReward(state.player, finResult, "kbo_cup");
assert.ok(finReward && typeof finReward.won === "boolean");

// Force player team to 1st place so checkPostseasonAdvance always produces a bracket
const myTeam = state.league.teams.find((tm) => tm.isPlayerTeam);
myTeam.record.w = 95;
myTeam.record.l = 30;
const ps = checkPostseasonAdvance(state.player, state.league);
assert.ok(ps && ps.opponent, "Expected postseason bracket for 1st-place team");
const psGame = simulatePostseasonGame(state.player, state.league, ps.opponent, ps.stage, null);
assert.ok(psGame && (psGame.winner || psGame.home.score === psGame.away.score));
applyRoundReward(state.player, ps.round, true);
pushPostseasonRecord(state.player, ps.stage, ps.round, true);
assertAllStatsFinite(state.player, "Pro1 Postseason");

// Free Agency
state.player.contract.yearsLeft = 0;
state.player.kboQualifiedSeasons = Math.max(8, Number(state.player.kboQualifiedSeasons ?? 0)); // first KBO FA requires registration seasons
const fa = checkFreeAgency(state.player);
assert.ok(fa && Array.isArray(fa.offers));
applyFreeAgencyDecision(state.player, "stay");
assert.ok(state.player.contract.yearsLeft >= 1);
assert.equal(state.player.isFaSigned, true, "FA decision should set isFaSigned=true");

// MLB Stage transition & Retirement -> HoF -> Rebirth Upgrade -> Run 2 Succession
for (const k of BATTER_STATS) state.player.batter[k] = 280;
transitionToStage("mlb", getClubById("mlb_ny_bronx").nameKo, { clubId: "mlb_ny_bronx", jerseyNumber: 17 });
assert.equal(state.player.stage, "mlb");
runOneFullSeasonTicks({ skipClutch: true });
advanceToNextSeason();
transitionToStage("retire");
assert.equal(state.career.ended, true);

const hof = computeHallOfFameScore(state.player);
assert.ok(hof.total > 0);
recordRun(hof.total);
addBalance(1000);
const blockedTalent = purchasePermanent("talentSlots");
assert.equal(blockedTalent.ok, false);
assert.equal(blockedTalent.reason, "achievement_only");
const upgRes = purchasePermanent("capBoost", { stat: "contact" });
assert.equal(upgRes.ok, true);

// Seed a retired club plaque on kbo_busan #17 and start Run 2 with Same-Number Succession
state.player.clubId = "kbo_busan";
state.player.jerseyNumber = 17;
state.player.stage = "pro1";
state.player.championships = [{ year: 2033, stage: "pro1" }];
state.player.awards = [{ key: "mvp" }, { key: "mvp" }];
const kboHist = Array.from({ length: 10 }, (_, i) => ({ age: 20 + i, stage: "pro1", clubId: "kbo_busan", war: 7.0 }));
const inductRes = inductClubRetiredNumber(state.player, kboHist, state.regression);
assert.equal(inductRes.inducted, true);

const loadout = consumeLoadoutForCharacter();
resetState();
state.player = createPlayer({
  name: "박준서2세",
  talent: "power",
  favoriteClubId: "kbo_busan",
  jerseyNumber: 17,
  startingStat: loadout.startingStat,
  traits: loadout.traits,
  relics: loadout.relics,
  relicLevels: loadout.relicLevels,
});
state.player.clubId = "kbo_busan";
const plaque = checkSameNumberSuccession(state.player, state.regression);
assert.ok(plaque, "Expected Run 2 same-number succession plaque");
const succ = applySameNumberSuccession(state.player, plaque);
assert.equal(succ.initialClubTrustBonus, 15);
assertAllStatsFinite(state.player, "Run 2 Start");

// ── Integration Test 3: Clutch Trigger Control (autoMode ON + skipFinalsModal toggle) ──
resetState();
state.player = createPlayer({ name: "ClutchTester", talent: "all_round", favoriteClubId: "kbo_gwangju" });
startHighSchoolCareer("ClutchTester", "all_round", null);
ensureRunRivals(state);
state.gameDate = createGameDate();
state.autoMode = "two_way";

const origRand = Math.random;
try {
  // With skipFinalsModal = true, pendingClutch must NEVER trigger
  runOneFullSeasonTicks({ skipClutch: true });
  assert.equal(state.pendingClutch, null);

  // Start fresh season with skipFinalsModal = false & low random so clutch triggers in close game
  resetState();
  state.player = createPlayer({ name: "ClutchTester2", talent: "all_round", favoriteClubId: "kbo_gwangju" });
  startHighSchoolCareer("ClutchTester2", "all_round", null);
  ensureRunRivals(state);
  state.gameDate = createGameDate();
  state.autoMode = "two_way";
  setSetting("skipFinalsModal", false);

  let observedClutch = 0;
  for (let d = 0; d < 180 && !state.season.finished; d++) {
    advanceOneDay();
    if (state.pendingClutch) {
      observedClutch++;
      state.pendingClutch = null;
    }
  }
  // Capped at <= 3 per season
  assert.ok(observedClutch <= 3, `Clutch triggers exceeded season cap 3: ${observedClutch}`);
} finally {
  Math.random = origRand;
}

console.log("M8_INTEGRATION_PASS");
