import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();

const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { createPlayer } = await import("../src/systems/player.js");
const { MILITARY_OPTIONS, checkMilitaryTrigger, applyMilitaryService, calcSangmuPassProb } = await import("../src/systems/military.js");
const {
  updateFaRegistrationDays,
  classifyFaGrade,
  calcPostingFeeUsdMan,
  checkBiennialSecondaryDraft,
} = await import("../src/systems/faAndPosting.js");
const {
  evaluateAnnualSalary,
  resolveSalaryNegotiation,
  purchaseCareerShopItem,
  getEquippedShopBonuses,
} = await import("../src/systems/economy.js");
const { state, resetState } = await import("../src/state.js");

resetState();
state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
state.locale = "en"; // Verify KBO strategy also works cleanly in EN locale!

// 1. Military rules: no police option, early volunteer + mandatory age 27, 0 FA days on military service
assert.equal("police" in MILITARY_OPTIONS, false);
assert.ok("sangmu" in MILITARY_OPTIONS);
assert.ok("active_bulk" in MILITARY_OPTIONS);

const pYoung = createPlayer({ name: "Kim", talent: "fireball", favoriteClubId: "kbo_busan" });
pYoung.stage = "pro2";
pYoung.age = 20;
const trigEarly = checkMilitaryTrigger(pYoung, { allowEarlyVolunteer: true });
assert.equal(trigEarly.eligible, true);
assert.equal(trigEarly.mandatory, false);

pYoung.kboQualifiedSeasons = 1;
const sangmuRes = applyMilitaryService(pYoung, "sangmu", { forcePass: true });
assert.equal(sangmuRes.option, "sangmu");
assert.equal(sangmuRes.returnMonth, 7);
assert.equal(pYoung.kboQualifiedSeasons, 1); // Military service NEVER inflates FA seasons!

const pBulk = createPlayer({ name: "Bulk", talent: "power" });
pBulk.stage = "pro1";
pBulk.age = 27;
const powerBefore = pBulk.batter.power;
const contactBefore = pBulk.batter.contact;
applyMilitaryService(pBulk, "active_bulk");
assert.ok(pBulk.batter.power >= powerBefore + 8);
assert.ok(pBulk.batter.contact < contactBefore);
assert.ok(calcSangmuPassProb(pYoung) >= 0.15);

// 2. FA registration days (145-day rollover) & 2025.01 Grade A/B/C excluding multi-year contracts
const pFa = createPlayer({ name: "Star", talent: "contact" });
pFa.stage = "pro1";
pFa.clubId = "kbo_busan";
pFa.age = 26;
updateFaRegistrationDays(pFa, 100, 0, 0);
assert.equal(pFa.kboQualifiedSeasons, 0);
assert.equal(pFa.bankedPartialFaDays, 100);
updateFaRegistrationDays(pFa, 50, 0, 0);
assert.equal(pFa.kboQualifiedSeasons, 1);
assert.equal(pFa.bankedPartialFaDays, 5);

pFa.salary = 35000;
const salaries = [
  { clubId: "kbo_busan", salary: 120000, isMultiYearContract: true }, // excluded by 2025.01 rule
  { clubId: "kbo_busan", salary: 25000, isMultiYearContract: false },
  { clubId: "kbo_daegu", salary: 30000, isMultiYearContract: false },
];
assert.equal(classifyFaGrade(pFa, salaries), "A");

// Posting fee 2500*0.2 + 2500*0.175 + 1000*0.15 = 500 + 437.5 + 150 = 1088
assert.equal(calcPostingFeeUsdMan(6000), 1088);

// Biennial 2nd draft
const pStuck = createPlayer({ name: "Bench", talent: "defender" });
pStuck.stage = "pro2";
pStuck.clubId = "kbo_gwangju";
pStuck.pro2Seasons = 3;
const secDraft = checkBiennialSecondaryDraft(pStuck, 2028, null, () => 0.01);
assert.ok(secDraft);
assert.notEqual(secDraft.toClubId, "kbo_gwangju");

// 3. Salary evaluation, negotiation & 40-item shop purchase
pFa.seasonStats.pa = 520;
pFa.seasonStats.ab = 450;
pFa.seasonStats.h = 150;
pFa.seasonStats.bb = 60;
pFa.seasonStats.tb = 255;
const val = evaluateAnnualSalary(pFa);
assert.ok(val.recommendedSalary >= 3000);
pFa.money = 20000;
const neg = resolveSalaryNegotiation(pFa, "data_counter", val.recommendedSalary, () => 0.5);
assert.ok(neg.agreedSalary >= val.recommendedSalary);

const buyGear = purchaseCareerShopItem(pFa, "gear_01_ash_bat");
assert.equal(buyGear.ok, true);
assert.ok(pFa.money < 20000 + neg.agreedSalary);
const buyPhil = purchaseCareerShopItem(pFa, "phil_07_youth_baseball_scholarship");
assert.equal(buyPhil.ok, true);
const bonuses = getEquippedShopBonuses(pFa);
assert.equal(bonuses.contactBonus, 2);
assert.equal(bonuses.retiredNumberScoreBonus, 25);

console.log("M3_KBO_RULES_TEST_PASS");
