import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();

const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { state, resetState } = await import("../src/state.js");
const { createPlayer } = await import("../src/systems/player.js");
const { createLeague } = await import("../src/systems/league.js");

resetState();
const db = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
state.masterDb = db;
state.locale = "en";

const {
  ensureRunRivals,
  recordNemesisEncounter,
  getNemesisRematchLine,
  resolveNemesisAvenged,
  countPendingNemeses,
} = await import("../src/systems/rivals.js");

const {
  effectMultiplier,
  effectAdd,
  hasTraitFlag,
  evaluateMatchupTraitModifiers,
  evaluateSeasonTraitProgression,
} = await import("../src/systems/traitEffects.js");

const {
  STAGE_RULES,
  ABS_ZONE_SPEC,
  PITCH_CLOCK_SEC,
  evaluateAbsPitchCall,
  simulateGame,
} = await import("../src/systems/simulator.js");

const {
  pickClutchScenario,
  resolveClutchDecision,
} = await import("../src/systems/clutchAtBat.js");

const {
  pickDilemmaEvent,
  applyDilemmaOutcome,
  generateMediaReaction,
} = await import("../src/systems/seasonEvents.js");

const { ProceduralBaseballAudio } = await import("../src/audio/proceduralAudio.js");
const { sfx } = await import("../src/assets/audio.js");

// Deterministic PRNG helper for repeatable M4 assertions
function mulberry32(seed = 42) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. 150 named rivals & cross-run nemesis ledger
const rng = mulberry32(2026);
const runRivals = ensureRunRivals(state, rng);
assert.equal(runRivals.length, 150);
for (const r of runRivals) {
  assert.ok(r.id && r.clubId);
  assert.ok(Array.isArray(r.fixedTraits));
  for (const val of Object.values(r.stats)) {
    assert.ok(Number.isFinite(val) && val > 0);
  }
}

const meta = {
  runs: 0,
  nemesisLedger: {},
  rebirthPoints: 0,
};
const nemesisId = "np_hs_01_kang_taehoon";
const enc = recordNemesisEncounter({
  meta,
  rivalId: nemesisId,
  streakBrokenType: "scoreless_innings",
  streakValue: 14,
  stage: "high",
  year: 2026,
});
assert.ok(enc && meta.nemesisLedger[nemesisId]);
assert.equal(meta.nemesisLedger[nemesisId].encounters, 1);
assert.equal(meta.nemesisLedger[nemesisId].avengedCount, 0);
assert.equal(countPendingNemeses(meta), 0, "Run 1 grudges must not count as cross-run past-life nemeses");
meta.runs = 1;
assert.equal(countPendingNemeses(meta), 1, "Run 2 should see pending cross-run nemesis from Run 1");

const kang = db.namedPlayers.byId.get(nemesisId);
const rematchKo = getNemesisRematchLine(kang, meta, "ko");
const rematchEn = getNemesisRematchLine(kang, meta, "en");
assert.ok(typeof rematchKo === "string" && rematchKo.length > 5);
assert.ok(typeof rematchEn === "string" && rematchEn.length > 5);

const avenged = resolveNemesisAvenged({ meta, rivalId: nemesisId, locale: "ko" });
assert.equal(avenged.avenged, true);
assert.ok(avenged.bonusRebirthPts >= 25);
assert.ok(typeof avenged.nemesisLine === "string" && avenged.nemesisLine.length > 5);
const repeatAvenge = resolveNemesisAvenged({ meta, rivalId: nemesisId, locale: "ko" });
assert.equal(repeatAvenge.bonusRebirthPts, 0);

// 2. 70-trait evaluator + legacy exports + seasonal progression
const p = createPlayer({ name: "Tester", talent: "two_way", favoriteClubId: "kbo_gwangju" });
p.traits = ["clutch"];
p.relics = ["lucky_bat"];
p.relicLevels = { lucky_bat: 3 };
p.catalogTraits = ["clutch_hitter_blue", "lefty_killer", "choker_red"];
assert.equal(effectMultiplier(p, "walkoffChance"), 2.0);
assert.equal(effectAdd(p, "walkoffChance", "flatAddPct"), 7);
assert.equal(effectAdd(p, "fameGain"), 0);
assert.equal(hasTraitFlag(p, "clutch"), false);

const allCatalogIds = db.traits.all.map((t) => t.id);
const evalAll = evaluateMatchupTraitModifiers(
  {
    bats: "L",
    catalogTraits: allCatalogIds,
  },
  {
    throws: "L",
    velocity: 140,
    control: 130,
    catalogTraits: allCatalogIds,
  },
  {
    runners: [true, true, false],
    inning: 9,
    leadDiff: -1,
    pitchCount: 85,
    pitchType: "fastball",
    isHomeGame: true,
    isPostseason: true,
    isBorderline: true,
    isNemesis: true,
  }
);
for (const k of [
  "contactDiffAdd",
  "eyeDiffAdd",
  "handPenaltyAdd",
  "inPlayHitAddPct",
  "hrAddPct",
  "doubleAddPct",
  "tripleAddPct",
  "bbAddPct",
  "kAddPct",
  "mentalEdgeAdd",
  "fatiguePenaltyAdd",
]) {
  assert.ok(Number.isFinite(evalAll[k]), `Non-finite modifier ${k}: ${evalAll[k]}`);
}

const pProg = createPlayer({ name: "Upgrader", talent: "contact" });
pProg.catalogTraits = ["clutch_hitter_blue", "walk_risk"];
const progRes = evaluateSeasonTraitProgression(pProg, {
  avg: 0.355,
  rispAvg: 0.375,
  rispPa: 45,
  walkRate: 0.05,
  bb9: 2.1,
  ip: 120,
  k9: 9.5,
  era: 2.40,
  pa: 480,
});
assert.ok(pProg.catalogTraits.includes("clutch_god_gold"), "Expected clutch_hitter_blue upgrade to clutch_god_gold");
assert.ok(progRes.upgraded.length >= 1);
assert.ok(!pProg.catalogTraits.includes("walk_risk"), "Expected walk_risk red trait cure when bb9 <= 2.5");

// 3. Simulator ABS spec, pitch clock, sangmu rule, park factor, lastPitchTelemetry
assert.ok(STAGE_RULES.sangmu);
assert.equal(STAGE_RULES.sangmu.regulation, 9);
assert.equal(PITCH_CLOCK_SEC.basesEmpty, 18);
assert.equal(PITCH_CLOCK_SEC.withRunners, 23);
assert.ok(ABS_ZONE_SPEC && ABS_ZONE_SPEC.clipRadiusMm > 0);

const borderStrike = evaluateAbsPitchCall({ xCm: 22.8, zPct: 0.42 }, 182);
assert.equal(borderStrike.isStrike, true);
assert.equal(borderStrike.isBorderlineClip, true);

p.stage = "pro1";
p.clubId = "kbo_daegu";
const lg = createLeague("pro1", "Daegu Monarchs", { player: p, rivals: runRivals });
state.league = lg;
state.player = p;
const g = simulateGame(lg, { home: lg.teams[0].id, away: lg.teams[1].id }, p);
assert.ok(g && g.lastPitchTelemetry);
assert.ok(typeof g.lastPitchTelemetry.isStrike === "boolean");
assert.ok(Number.isFinite(g.lastPitchTelemetry.pitchClockSec));

// 4. All 25 clutchScenarios x 4 options
assert.equal(db.events.clutchScenarios.length, 25);
const pickedClutch = pickClutchScenario({ stage: "pro1", role: "batter" }, rng);
assert.ok(pickedClutch && Array.isArray(pickedClutch.tacticalOptions));
for (let i = 0; i < 200; i++) {
  const sBat = pickClutchScenario({ stage: "pro1", role: "batter", allowPastLifeNemesis: false }, mulberry32(1000 + i));
  const sPit = pickClutchScenario({ stage: "pro1", role: "pitcher", allowPastLifeNemesis: false }, mulberry32(2000 + i));
  assert.notEqual(sBat.id, "cl_bat_04_nemesis_closer_showdown");
  assert.notEqual(sPit.id, "cl_pit_16_nemesis_slugger_rematch");
}
for (const scenario of db.events.clutchScenarios) {
  assert.equal(scenario.tacticalOptions.length, 4);
  for (const opt of scenario.tacticalOptions) {
    const res = resolveClutchDecision(scenario, opt.id, p, kang, rng);
    assert.ok(typeof res.success === "boolean");
    assert.ok(Number.isFinite(res.prob) && res.prob >= 0.05 && res.prob <= 0.95);
    assert.ok(typeof res.outcomeType === "string" && res.outcomeType.length > 0);
    assert.ok(res.statDelta && typeof res.statDelta === "object");
    assert.ok(typeof res.audioCue === "string" && res.audioCue.length > 0);
    assert.ok(typeof res.playByPlay === "string" && res.playByPlay.length > 0);
  }
}

// 5. All 60 dilemma events & 50 media templates
assert.equal(db.events.dilemmas.length, 60);
const pDil = createPlayer({ name: "DilemmaKid", talent: "fireball" });
pDil.stage = "high";
pDil.age = 17;
const pickedDil = pickDilemmaEvent(pDil, "high", rng);
assert.ok(pickedDil && pickedDil.choices.length >= 2);
for (const ev of db.events.dilemmas) {
  for (let i = 0; i < ev.choices.length; i++) {
    const clone = createPlayer({ name: "DilClone", talent: "two_way" });
    clone.stage = ev.stageScope?.[0] ?? "pro1";
    clone.money = 50000;
    const dRes = applyDilemmaOutcome(clone, ev, i, mulberry32(ev.index * 17 + i));
    assert.ok(["great", "ok", "bad"].includes(dRes.tier));
    assert.ok(Number.isFinite(clone.batter.power));
    assert.ok(Number.isFinite(clone.pitcher.velocity));
    assert.ok(Number.isFinite(clone.fame));
  }
}

state.regression = { runs: 0, nemesisLedger: {} };
state.mediaFeed = [];
for (let i = 0; i < 60; i++) {
  const item = generateMediaReaction("milestone", {
    playerName: "Tester",
    clubName: "Gwangju Sabers",
    statLine: "4-for-4, 2 HR",
    rivalName: "Taeyul Kang",
  }, "en", rng);
  assert.ok(item && !item.headline.includes("{playerName}") && item.headline.length > 3);
  assert.notEqual(item.category, "nemesis_rematch_revenge", "Run 1 media must exclude past-life nemesis templates");
}
assert.equal(state.mediaFeed.length, 20);

// 6. ProceduralBaseballAudio 12+ methods on MockAudioContext
function makeAudioNodeMock() {
  return {
    type: "sine",
    frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
    Q: { value: 1 },
    gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
    buffer: null,
    loop: false,
    connect(target) { return target; },
    disconnect() {},
    start() {},
    stop() {},
  };
}
class MockAudioContext {
  constructor() {
    this.currentTime = 0;
    this.sampleRate = 44100;
    this.state = "running";
    this.destination = { maxChannelCount: 2 };
  }
  resume() { this.state = "running"; }
  createOscillator() { return makeAudioNodeMock(); }
  createGain() { return makeAudioNodeMock(); }
  createBiquadFilter() { return makeAudioNodeMock(); }
  createBuffer(channels, length, sampleRate) {
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      getChannelData: () => new Float32Array(length),
    };
  }
  createBufferSource() { return makeAudioNodeMock(); }
}

const sfxEngine = new ProceduralBaseballAudio(MockAudioContext);
const protoNames = Object.getOwnPropertyNames(ProceduralBaseballAudio.prototype)
  .filter((n) => /^(play|start|stop)[A-Z]/.test(n));
assert.ok(protoNames.length >= 12, `Expected >=12 SFX methods, got ${protoNames.length}: ${protoNames.join(",")}`);
for (const method of protoNames) {
  sfxEngine[method]();
}
sfxEngine.stopClutchHeartbeat();

// Headless audio.js compatibility check
for (const cue of ["absBeep", "pitchClockTick", "brokenBat", "mittPop", "clutchHeartbeatStart", "clutchHeartbeatStop", "nemesisSting", "cardUpgrade"]) {
  sfx(cue);
}

console.log("M4_SIM_CLUTCH_TEST_PASS");
