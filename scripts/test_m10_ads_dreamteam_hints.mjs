import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();

const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { state, resetState } = await import("../src/state.js");
const { createPlayer, applyInjury, canUndoInjuryWithAd, undoInjuryWithAftereffect, MAX_AD_INJURY_UNDO_PER_CAREER } = await import("../src/systems/player.js");
const { startHighSchoolCareer, captureSeasonStartSnapshot, canReplaySeasonWithAd, replaySeasonFromSnapshot } = await import("../src/systems/career.js");
const { createGameDate } = await import("../src/systems/tick.js");
const { doDailyAction } = await import("../src/systems/week.js");
const { rollWeeklyCoachHints, getActiveCoachHintForPreset } = await import("../src/systems/autoTrain.js");
const {
  resetRegressionMeta,
  loadRegressionMeta,
  getRemainingDailyAdDoubles,
  claimCareerAdDoubleBonus,
  hasDoubledCareerRp,
  MAX_DAILY_AD_RP_DOUBLE,
} = await import("../src/systems/regression.js");
const { createSeededRng } = await import("../src/systems/shareAndChallenge.js");
const {
  archiveRetiredLegendCard,
  backfillLegendCardsFromPlaques,
  assignCardToSlot,
  autoAssignDreamLineup,
  computeDreamTeamSummary,
  createDreamMatch,
  stepDreamInning,
  resolveDreamClutch,
  simDreamMatchToEnd,
  isDreamStageUnlocked,
} = await import("../src/systems/dreamTeam.js");

resetState();
resetRegressionMeta();
state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });

// ── 1. P0-4a: Injury + Permanent Aftereffect Undo (2/career) ──────────────
{
  const p = createPlayer({ name: "UndoHero", talent: "power", favoriteClubId: "kbo_busan" });
  const beforeVel = p.pitcher.velocity;
  const beforeBrk = p.pitcher.breaking;
  // Force severe elbow injury & aftereffect via deterministic RNG or direct injection
  applyInjury(p, "severe", { bodyPart: "elbow" });
  p.injury.aftereffect = {
    severity: "severe",
    surgery: true,
    affected: [
      { group: "pitcher", stat: "velocity", delta: -5 },
      { group: "pitcher", stat: "breaking", delta: -5 },
    ],
  };
  p.pitcher.velocity = Math.max(20, +(beforeVel - 5).toFixed(1));
  p.pitcher.breaking = Math.max(20, +(beforeBrk - 5).toFixed(1));

  assert.equal(canUndoInjuryWithAd(p), true);
  const res1 = undoInjuryWithAftereffect(p);
  assert.equal(res1.ok, true);
  assert.equal(p.injury, null);
  assert.equal(p.pitcher.velocity, beforeVel);
  assert.equal(p.pitcher.breaking, beforeBrk);
  assert.ok(p.stamina >= 85);
  assert.equal(res1.remaining, MAX_AD_INJURY_UNDO_PER_CAREER - 1);

  // Second undo works
  p.injury = { severity: "minor", bodyPart: "wrist", weeksLeft: 1, surgery: false, aftereffect: null };
  assert.equal(canUndoInjuryWithAd(p), true);
  const res2 = undoInjuryWithAftereffect(p);
  assert.equal(res2.ok, true);
  assert.equal(res2.remaining, 0);

  // Third undo blocked
  p.injury = { severity: "minor", bodyPart: "wrist", weeksLeft: 1, surgery: false, aftereffect: null };
  assert.equal(canUndoInjuryWithAd(p), false);
  const res3 = undoInjuryWithAftereffect(p);
  assert.equal(res3.ok, false);
}

// ── 2. P0-4b: Replay Bad Season Once per Career ───────────────────────────
{
  resetState();
  state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
  const p = createPlayer({ name: "RetryKid", talent: "all_round", favoriteClubId: "kbo_seoul_jamsil_navy" });
  state.player = p;
  state.gameDate = createGameDate();
  startHighSchoolCareer("RetryKid", "all_round", null);
  captureSeasonStartSnapshot();

  const origContact = state.player.batter.contact;
  state.player.batter.contact = +(origContact + 12).toFixed(1);
  state.gameDate.month = 9;
  state.gameDate.day = 182;
  state.gameDate.dayOfMonth = 2;
  state.season.weekIndex = 10;
  state.season.finished = true;

  assert.equal(canReplaySeasonWithAd(), true);
  const rep = replaySeasonFromSnapshot();
  assert.equal(rep.ok, true);
  assert.equal(state.player.batter.contact, origContact);
  assert.equal(state.gameDate.month, 3);
  assert.equal(state.gameDate.day, 1);
  assert.equal(state.season.weekIndex, 0);
  assert.equal(state.season.finished, false);
  assert.equal(state.player.adSeasonRetryUsed, true);
  // Cannot replay twice in the same career
  assert.equal(canReplaySeasonWithAd(), false);
}

// ── 3. P0-4c: Double Retirement Rebirth Points (3/day + careerId guard) ───
{
  resetRegressionMeta();
  const day1 = new Date(2026, 11, 4, 12, 0, 0);
  const day2 = new Date(2026, 11, 5, 9, 0, 0);
  assert.equal(getRemainingDailyAdDoubles(day1), MAX_DAILY_AD_RP_DOUBLE);

  const c1 = claimCareerAdDoubleBonus("car_1", 120, day1);
  assert.equal(c1.ok, true);
  assert.equal(c1.bonusAdded, 120);
  assert.equal(c1.remainingToday, 2);
  assert.equal(hasDoubledCareerRp("car_1"), true);

  // Duplicate careerId rejected
  const dup = claimCareerAdDoubleBonus("car_1", 120, day1);
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, "already_claimed");

  assert.equal(claimCareerAdDoubleBonus("car_2", 80, day1).ok, true);
  assert.equal(claimCareerAdDoubleBonus("car_3", 90, day1).ok, true);
  assert.equal(getRemainingDailyAdDoubles(day1), 0);

  const over = claimCareerAdDoubleBonus("car_4", 100, day1);
  assert.equal(over.ok, false);
  assert.equal(over.reason, "daily_limit");

  // Resets on next calendar day
  assert.equal(getRemainingDailyAdDoubles(day2), MAX_DAILY_AD_RP_DOUBLE);
  const nextDayClaim = claimCareerAdDoubleBonus("car_4", 100, day2);
  assert.equal(nextDayClaim.ok, true);
  assert.equal(nextDayClaim.remainingToday, 2);
}

// ── 4. P1-6: Weekly Coach/Mentor '!' Training Join ────────────────────────
{
  resetState();
  resetRegressionMeta();
  state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
  const p = createPlayer({ name: "HintPlayer", talent: "slugger", favoriteClubId: "kbo_busan" });
  p.ownedShopItems = ["staff_batting_specialist"];
  state.player = p;
  state.gameDate = createGameDate();
  startHighSchoolCareer("HintPlayer", "slugger", null);

  const hints = rollWeeklyCoachHints(p, state.regression, () => 0.1);
  assert.ok(hints.length >= 1, "Staff owner should get at least 1 weekly ! hint");
  state.season.weeklyHints = hints;
  const firstHint = hints[0];
  state.autoMode = firstHint.presetKey;
  assert.ok(getActiveCoachHintForPreset(state.season, firstHint.presetKey));

  const act = doDailyAction("train", "batting", { stat: firstHint.bonusStat });
  assert.equal(act.ok, true);
  assert.equal(act.result.coachCombo, true);
  assert.equal(firstHint.claimedThisWeek, true);
  assert.ok((act.result.gained[firstHint.bonusStat] ?? 0) >= 0.8, "Expected +0.8 bonus stat burst on first ! train");
}

// ── 5. P1-5: Retired Legend Dream Team (9B + 6P, Two-Way 🔗, Synergy, CPU Quest)
{
  resetRegressionMeta();
  const meta = loadRegressionMeta();

  // Archive 3 retired Busan players (1 Two-Way + 1 Slugger + 1 Fireballer) -> 3-club Bronze Synergy (+3%)
  const twoWay = createPlayer({ name: "OhtaniKim", talent: "all_round", archetype: "two_way", favoriteClubId: "kbo_busan", jerseyNumber: 17 });
  twoWay.careerId = "leg_2way";
  twoWay.clubId = "kbo_busan";
  twoWay.stage = "pro1";
  for (const k of Object.keys(twoWay.batter)) twoWay.batter[k] = 180;
  for (const k of Object.keys(twoWay.pitcher)) twoWay.pitcher[k] = 175;
  const cTwo = archiveRetiredLegendCard(twoWay, 350, meta);
  assert.equal(cTwo.isTwoWay, true);

  const slug = createPlayer({ name: "LeeSlugger", talent: "power", archetype: "slugger", favoriteClubId: "kbo_busan", jerseyNumber: 10 });
  slug.careerId = "leg_bat";
  slug.clubId = "kbo_busan";
  slug.stage = "pro1";
  for (const k of Object.keys(slug.batter)) slug.batter[k] = 170;
  archiveRetiredLegendCard(slug, 280, meta);

  const ace = createPlayer({ name: "ChoiAce", talent: "fireball", archetype: "fireballer", favoriteClubId: "kbo_busan", jerseyNumber: 11 });
  ace.careerId = "leg_pit";
  ace.clubId = "kbo_busan";
  ace.stage = "pro1";
  for (const k of Object.keys(ace.pitcher)) ace.pitcher[k] = 172;
  archiveRetiredLegendCard(ace, 260, meta);

  assert.equal(meta.legendCards.length, 3);
  const lineup = autoAssignDreamLineup(meta);
  // Two-way card should be placed in 1 batter slot AND 1 pitcher slot
  const batSlots = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];
  const pitSlots = ["SP1", "SP2", "SP3", "RP1", "RP2", "CP"];
  const twoWayBatCount = batSlots.filter((s) => lineup[s] === "leg_2way").length;
  const twoWayPitCount = pitSlots.filter((s) => lineup[s] === "leg_2way").length;
  assert.equal(twoWayBatCount, 1);
  assert.equal(twoWayPitCount, 1);

  const sum = computeDreamTeamSummary(meta);
  assert.equal(sum.dominantClubId, "kbo_busan");
  assert.equal(sum.dominantCount, 3);
  assert.equal(sum.synergyBonusPct, 3);
  assert.ok(sum.teamOvr > 42);

  // Manual slot assignment keeps two-way across bat+pit
  const rAssign = assignCardToSlot(meta, "DH", "leg_2way");
  assert.equal(rAssign.ok, true);
  assert.equal(meta.dreamTeam.lineup.DH, "leg_2way");

  // CPU Quest: Bronze 1 unlocked, Bronze 2 locked until Bronze 1 cleared
  assert.equal(isDreamStageUnlocked("bronze_1", meta), true);
  assert.equal(isDreamStageUnlocked("bronze_2", meta), false);

  const match = createDreamMatch("bronze_1", meta, "ko");
  // Force a clutch situation at 7th inning and resolve directly
  match.inning = 7;
  match.isTop = false;
  match.inningsCpu = [0, 0, 0, 0, 0, 0, 0];
  match.inningsMy = [0, 0, 0, 0, 0, 0];
  match.myScore = 2;
  match.cpuScore = 3;
  const qRng = createSeededRng("DREAM_M10_SEED");
  stepDreamInning(match, { meta, allowClutch: true, rng: qRng, locale: "ko" });
  if (match.pendingClutch) {
    const clRes = resolveDreamClutch(match, { mode: "direct", directOutcome: "HR", meta, locale: "ko" });
    assert.equal(clRes.ok, true);
    assert.ok(match.myScore >= 3);
  }
  simDreamMatchToEnd(match, meta, qRng, "ko");
  assert.equal(match.finished, true);
  if (match.winner === "my") {
    assert.ok(meta.dreamTeam.clearedStages.includes("bronze_1"));
    assert.equal(isDreamStageUnlocked("bronze_2", meta), true);
  }

  // Plaque backfill must preserve pitcher > batter for pitchers and batter > pitcher for batters
  meta.hallOfRecords = {
    kbo_seoul_jamsil_navy: {
      retiredNumbers: [
        { jerseyNumber: 21, playerName: "PlaqueAce", role: "pitcher", archetype: "fireballer", careerWar: 60 },
        { jerseyNumber: 33, playerName: "PlaqueBat", role: "batter", archetype: "slugger", careerWar: 60 },
      ],
    },
  };
  const backfilled = backfillLegendCardsFromPlaques(meta);
  assert.equal(backfilled, 2);
  const plAce = meta.legendCards.find((c) => c.name === "PlaqueAce");
  const plBat = meta.legendCards.find((c) => c.name === "PlaqueBat");
  assert.ok(plAce && plAce.pitOvr > plAce.batOvr, `Expected pitcher plaque pitOvr > batOvr, got ${plAce?.pitOvr} vs ${plAce?.batOvr}`);
  assert.ok(plBat && plBat.batOvr > plBat.pitOvr, `Expected batter plaque batOvr > pitOvr, got ${plBat?.batOvr} vs ${plBat?.pitOvr}`);

  // Heal pre-corrupted v=20261204a cards where pitOvr === batOvr
  plAce.pitOvr = 68;
  plAce.batOvr = 68;
  plBat.pitOvr = 121;
  plBat.batOvr = 121;
  const healedCount = backfillLegendCardsFromPlaques(meta);
  assert.equal(healedCount, 2);
  assert.ok(plAce.pitOvr > plAce.batOvr);
  assert.ok(plBat.batOvr > plBat.pitOvr);
}

console.log("M10_ADS_DREAMTEAM_HINTS_PASS");
