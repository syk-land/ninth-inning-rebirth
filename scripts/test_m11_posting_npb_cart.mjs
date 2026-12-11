import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();

const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { getTeamPool, getStageInfo } = await import("../src/data/teams.js");
const { createPlayer, getPlayerStatCap, nationalTeamRating } = await import("../src/systems/player.js");
const { createLeague } = await import("../src/systems/league.js");
const { STAGE_RULES } = await import("../src/systems/simulator.js");
const { checkPromotion, checkDemotion, transitionToStage } = await import("../src/systems/career.js");
const { checkPostseasonAdvance, NPB_BRACKET, seriesLengthFor } = await import("../src/systems/postseason.js");
const { evaluateAndApplySeasonAwards } = await import("../src/systems/awards.js");
const { checkClubRetiredNumberEligibility } = await import("../src/systems/hallOfFame.js");
const {
  formatDualOfferValue,
  checkOverseasWindowEligibility,
  checkKboReturnFaEligibility,
  createOverseasWindowSession,
  stepOverseasWindowDay,
  resolveOverseasChoice,
  acceptOverseasOffer,
  generateKboReturnOffers,
  acceptKboReturnOffer,
} = await import("../src/systems/overseasWindow.js");
const {
  getUncontractedStaffBundleQuote,
  purchaseUncontractedStaffBundle,
  purchaseCareerShopCart,
} = await import("../src/systems/economy.js");
const { createGameDate } = await import("../src/systems/tick.js");
const { state } = await import("../src/state.js");

const db = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });

// 1. 12 NPB homage clubs + zero real trademark leakage
const npbClubs = db.clubs.npb;
assert.equal(npbClubs.length, 12);
const forbiddenRe = /요미우리|자이언츠|한신|타이거스|주니치|드래곤즈|야쿠르트|스왈로즈|베이스타즈|소프트뱅크|닛폰햄|라쿠텐|세이부|오릭스|버팔로스|고시엔|사와무라/i;
for (const c of npbClubs) {
  assert.ok(!forbiddenRe.test(`${c.nameKo} ${c.nameEn} ${c.stadium?.nameKo || ""} ${c.minorAffiliates?.npb2 || ""}`), `Trademark risk in ${c.id}`);
  assert.ok(db.visuals.palettesByClubId[c.id], `Missing palette for ${c.id}`);
}
assert.equal(getTeamPool("npb", "ko").length, 12);
assert.equal(getTeamPool("npb2", "ko").length, 12);
assert.equal(getStageInfo("npb", "ko").weeksPerSeason, 25);
assert.equal(getStageInfo("npb2", "ko").weeksPerSeason, 21);

// 2. NPB league creation, rules, promotion/demotion, postseason & Ace award
const p = createPlayer({ name: "이도류", talent: "all_round", favoriteClubId: "kbo_busan" });
state.player = p;
state.gameDate = createGameDate(2028);
transitionToStage("npb2", null);
assert.equal(p.stage, "npb2");
assert.equal(getPlayerStatCap(p, "contact"), 255);
assert.equal(STAGE_RULES.npb.maxExtra, 3);
assert.equal(STAGE_RULES.npb.tiebreaker, null);

for (const k of ["contact", "power", "eye", "speed", "defense"]) p.batter[k] = 200;
for (const k of ["velocity", "control", "breaking", "stamina", "mental"]) p.pitcher[k] = 200;
assert.equal(checkPromotion(p), "npb");

transitionToStage("npb", null, { clubId: p.clubId });
assert.equal(p.stage, "npb");
assert.equal(getPlayerStatCap(p, "velocity"), 350);
const npbLeague = state.league;
assert.equal(npbLeague.teams.length, 12);
npbLeague.teams.find((tm) => tm.isPlayerTeam).record = { w: 80, l: 40, t: 2 };
const psNpb = checkPostseasonAdvance(p, npbLeague);
assert.ok(psNpb);
assert.deepEqual(psNpb.bracket, NPB_BRACKET);
assert.equal(seriesLengthFor("npb", "js"), 7);

p.seasonStats = { ab: 200, h: 75, hr: 15, rbi: 55, ip: 45, ipOuts: 135, er: 6, w: 10, pK: 60, games: 40 };
const wonAwards = evaluateAndApplySeasonAwards(p, npbLeague, state.gameDate);
assert.ok(wonAwards.includes("aceTrophy"), `Expected aceTrophy in ${wonAwards}`);

for (const k of ["contact", "power", "eye", "speed", "defense"]) p.batter[k] = 110;
for (const k of ["velocity", "control", "breaking", "stamina", "mental"]) p.pitcher[k] = 110;
assert.equal(checkDemotion(p), "npb2");

// 3. D-30 Overseas Window + D-20 / D-11 choices + NPB -18% 2Y MLB Clause -> MLB Window
const pKbo = createPlayer({ name: "포스팅영웅", talent: "power", favoriteClubId: "kbo_gwangju" });
for (const k of ["contact", "power", "eye", "speed", "defense"]) pKbo.batter[k] = 185;
for (const k of ["velocity", "control", "breaking", "stamina", "mental"]) pKbo.pitcher[k] = 165;
pKbo.stage = "pro1";
pKbo.clubId = "kbo_gwangju";
pKbo.teamName = "광주 세이버즈";
pKbo.kboSeasons = 6; // +1 at season end => 7 seasons
state.player = pKbo;
state.gameDate = createGameDate(2032);
state.league = createLeague("pro1", pKbo.teamName, { player: pKbo });
state.season = { stage: "pro1", weekIndex: 24, dayIndex: 0, weekActions: [], weekResults: [], finished: true };

const elig = checkOverseasWindowEligibility(pKbo);
assert.equal(elig?.eligible, true);
assert.equal(elig.sourceLeague, "kbo");
assert.equal(elig.windowType, "posting");

function makeSeqRng(vals) {
  let i = 0;
  return () => vals[i++ % vals.length];
}

const sess = createOverseasWindowSession(pKbo, elig, makeSeqRng([0.2, 0.4, 0.7, 0.1]));
assert.equal(sess.dayLeft, 30);
assert.ok(sess.scheduledPool.some((o) => o.league === "npb"));

let sawD20 = false;
let sawD11 = false;
let guard = 45;
while (!sess.finished && guard-- > 0) {
  const step = stepOverseasWindowDay(sess, pKbo, makeSeqRng([0.1, 0.02, 0.5]));
  if (step.reason === "media_d20") {
    sawD20 = true;
    resolveOverseasChoice(sess, pKbo, "media_d20", "aggressive_pr", () => 0.1);
  } else if (step.reason === "showcase_d11") {
    sawD11 = true;
    resolveOverseasChoice(sess, pKbo, "showcase_d11", "join_showcase", () => 0.2);
  }
}
assert.ok(sawD20 && sawD11, "D-20 and D-11 choices must pause countdown cleanly");
assert.equal(sess.finished, true);
assert.ok(sess.activeOffers.length > 0 || sess.withdrawnOffers.length > 0);

// Sign NPB offer with -18% 2-year MLB posting clause
const npbOffer = sess.activeOffers.find((o) => o.league === "npb" && o.canAttachMlbClause)
  ?? createOverseasWindowSession(pKbo, elig, () => 0.3).scheduledPool.find((o) => o.league === "npb" && o.canAttachMlbClause);
assert.ok(npbOffer, "Expected 3+ year NPB offer");
const dualNpbStr = formatDualOfferValue(npbOffer.annualValue, "npb", "ko");
assert.ok(dualNpbStr.includes("억") && dualNpbStr.includes("약 "), `Unexpected dual NPB str: ${dualNpbStr}`);
assert.equal(formatDualOfferValue(800, "mlb", "ko"), "800만$ (약 11억 2,000만원)");
assert.match(formatDualOfferValue(30000, "npb", "ko"), /\(약 3억원\)$/);

const signNpb = acceptOverseasOffer(pKbo, npbOffer, { useMlbClause: true });
assert.equal(signNpb.ok, true);
assert.equal(signNpb.clauseApplied, true);
assert.equal(pKbo.stage, "npb");
assert.equal(pKbo.npbMlbClause?.active, true);
assert.equal(pKbo.kboOriginClubId, "kbo_gwangju");

// After 2 NPB seasons (before increment: npbSeasons = 1, end of 2nd season -> npbSeasonsAfter = 2)
delete pKbo._overseasResolvedThisSeason;
pKbo.npbSeasons = 1;
const mlbViaClause = checkOverseasWindowEligibility(pKbo);
assert.equal(mlbViaClause?.eligible, true);
assert.equal(mlbViaClause.windowType, "npb_clause_posting");
assert.deepEqual(mlbViaClause.targetLeagues, ["mlb"]);

// 4. Veteran MLB -> KBO Return FA Homecoming
pKbo.stage = "mlb";
pKbo.age = 34;
pKbo.money = 1000; // USD_MAN
delete pKbo._kboReturnResolvedThisSeason;
const retElig = checkKboReturnFaEligibility(pKbo);
assert.equal(retElig?.eligible, true);
const retOffers = generateKboReturnOffers(pKbo, () => 0.2);
const homeOffer = retOffers.find((o) => o.isHomecoming);
assert.ok(homeOffer && homeOffer.clubId === "kbo_gwangju");
const retRes = acceptKboReturnOffer(pKbo, homeOffer);
assert.equal(retRes.ok, true);
assert.equal(pKbo.stage, "pro1");
assert.equal(pKbo.clubId, "kbo_gwangju");
assert.ok((pKbo.kboReturnHofBonus ?? 0) >= 25);

// Confirm HoF checks KBO return bonus cleanly
pKbo.careerHistory = Array.from({ length: 8 }, () => ({ stage: "pro1", clubId: "kbo_gwangju", war: 4.0 }));
pKbo.championships = [{ stage: "pro1", round: "ks" }];
const hof = checkClubRetiredNumberEligibility(pKbo);
assert.equal(hof.eligible, true);

// 5. Career Shop Staff 10% Bundle & Multi-Item Cart
const pShop = createPlayer({ name: "쇼핑왕", talent: "contact" });
pShop.stage = "pro1";
pShop.money = 100000;
const quote = getUncontractedStaffBundleQuote(pShop);
assert.ok(quote.count >= 2);
assert.equal(quote.discountPct, 10);
assert.equal(quote.discountedTotal, Math.round(quote.rawTotal * 0.9));
const bundleRes = purchaseUncontractedStaffBundle(pShop);
assert.equal(bundleRes.ok, true);
assert.equal(bundleRes.discountPct, 10);
assert.equal(getUncontractedStaffBundleQuote(pShop).count, 0);

const cartRes = purchaseCareerShopCart(pShop, ["gear_01_ash_bat", "gear_05_calfskin_glove"]);
assert.equal(cartRes.ok, true);
assert.equal(cartRes.count, 2);
assert.ok(pShop.ownedShopItems.includes("gear_01_ash_bat"));
assert.ok(pShop.ownedShopItems.includes("gear_05_calfskin_glove"));

console.log("M11_POSTING_NPB_CART_TEST_PASS");
