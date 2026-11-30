import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { installTestGlobals, nodeFetchJson, REPO_ROOT } from "./_test_env.mjs";

installTestGlobals();

const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { createPlayer } = await import("../src/systems/player.js");
const { state, resetState } = await import("../src/state.js");
const { ko } = await import("../src/i18n/ko.js");
const { en } = await import("../src/i18n/en.js");
const { DEFAULT_LOCALE, loadLocaleFromStorage, getLocale } = await import("../src/i18n/index.js");

resetState();
const db = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
state.masterDb = db;

const {
  computeHallOfFameScore,
  hofRank,
  checkClubRetiredNumberEligibility,
  inductClubRetiredNumber,
  checkSameNumberSuccession,
  applySameNumberSuccession,
  pickLegacyMentorEvent,
  applyLegacyMentorEvent,
} = await import("../src/systems/hallOfFame.js");

const {
  WEEKLY_UNDERDOG_THEMES,
  getWeeklyChallengeConfig,
  generateChallengeProofCode,
  renderRetirementShareCard,
} = await import("../src/systems/shareAndChallenge.js");

// 1. Default locale is English when no saved override exists
assert.equal(DEFAULT_LOCALE, "en");
loadLocaleFromStorage();
assert.equal(getLocale(), "en");

// 2. KBO & MLB Club Retired Number criteria & plaque storage
const kboLegend = createPlayer({ name: "GwangjuLegend", talent: "power", favoriteClubId: "kbo_gwangju" });
kboLegend.clubId = "kbo_gwangju";
kboLegend.jerseyNumber = 10;
kboLegend.stage = "pro1";
kboLegend.championships = [{ year: 2032, stage: "pro1" }];
kboLegend.awards = [{ key: "mvp" }, { key: "goldenGlove" }];
kboLegend.philanthropyRetiredBonus = 15;
kboLegend.careerStats = { h: 2100, hr: 380, rbi: 1200, w: 0, pK: 0, sv: 0 };

const clubHistory = Array.from({ length: 9 }, (_, i) => ({
  age: 20 + i,
  stage: "pro1",
  clubId: "kbo_gwangju",
  war: 6.5,
}));

const meta = {
  runCount: 2,
  hallOfRecords: {},
};

const hof = computeHallOfFameScore(kboLegend);
assert.ok(hof.total > 200);
assert.ok(["hof", "retiredJersey", "regular"].includes(hofRank(hof.total)));

const kboElig = checkClubRetiredNumberEligibility(kboLegend, clubHistory, meta);
assert.equal(kboElig.eligible, true);
assert.equal(kboElig.leagueType, "kbo");
assert.ok(kboElig.contributionScore >= 260);
assert.equal(kboElig.bonusPts, 180);

// Non-club high school seasons without clubId must NOT count toward KBO club retired number gate
const hsOnly = Array.from({ length: 10 }, (_, i) => ({ age: 16 + i, stage: "high", teamName: "Seoul HS", war: 8.0 }));
assert.equal(checkClubRetiredNumberEligibility(kboLegend, hsOnly, meta).eligible, false);

const inducted = inductClubRetiredNumber(kboLegend, clubHistory, meta);
assert.equal(inducted.inducted, true);
assert.equal(meta.hallOfRecords.kbo_gwangju.retiredNumbers.length, 1);
assert.equal(meta.hallOfRecords.kbo_gwangju.retiredNumbers[0].jerseyNumber, 10);

const mlbStar = createPlayer({ name: "BronxAce", talent: "fireball", favoriteClubId: "mlb_ny_bronx" });
mlbStar.clubId = "mlb_ny_bronx";
mlbStar.jerseyNumber = 99;
mlbStar.stage = "mlb";
mlbStar.championships = [{ year: 2036, stage: "mlb" }];
mlbStar.awards = [{ key: "cyYoung" }, { key: "mvp" }];
const mlbHistory = Array.from({ length: 8 }, (_, i) => ({
  age: 24 + i,
  stage: "mlb",
  clubId: "mlb_ny_bronx",
  war: 7.2,
}));
const mlbElig = checkClubRetiredNumberEligibility(mlbStar, mlbHistory, meta);
assert.equal(mlbElig.eligible, true);
assert.equal(mlbElig.leagueType, "mlb");
assert.ok(mlbElig.contributionScore >= 310);
assert.equal(mlbElig.bonusPts, 350);

// 3. Same-number succession detection & buffs
const successor = createPlayer({ name: "Heir", talent: "power", favoriteClubId: "kbo_gwangju" });
successor.clubId = "kbo_gwangju";
successor.jerseyNumber = 10;
const plaque = checkSameNumberSuccession(successor, meta);
assert.ok(plaque && plaque.jerseyNumber === 10);
const succEffect = applySameNumberSuccession(successor, plaque);
assert.equal(succEffect.initialClubTrustBonus, 15);
assert.equal(succEffect.initialFameBonus, 25);
assert.equal(succEffect.mediaExpectationPressure, 1.15);
assert.equal(succEffect.unlockSpecialMentorChain, true);

// 4. All 20 legacy mentor events
assert.equal(db.legacy.legacyMentorEvents.length, 20);
assert.equal(pickLegacyMentorEvent({ ...kboLegend, stage: "high" }, { runs: 0 }, () => 0.1), null);
const pickedMentor = pickLegacyMentorEvent({ ...kboLegend, stage: "high" }, meta, () => 0.1);
assert.ok(pickedMentor);
for (const ev of db.legacy.legacyMentorEvents) {
  const clone = createPlayer({ name: "Mentee", talent: "two_way" });
  clone.stage = ev.triggerStage;
  const mRes = applyLegacyMentorEvent(clone, ev);
  assert.ok(mRes && Number.isFinite(clone.batter.contact) && Number.isFinite(clone.pitcher.control));
}

// 5. Weekly challenge & 1200x630 retirement share card
assert.ok(Array.isArray(WEEKLY_UNDERDOG_THEMES) && WEEKLY_UNDERDOG_THEMES.length >= 3);
const wConfA = getWeeklyChallengeConfig("2026-W48");
const wConfB = getWeeklyChallengeConfig("2026-W48");
assert.deepEqual(wConfA, wConfB);
assert.ok(wConfA.targetClubId);

const proof = generateChallengeProofCode({
  weekKey: "2026-W48",
  playerName: "GwangjuLegend",
  clubId: "kbo_daejeon",
  careerWar: 64.2,
  championships: 2,
});
assert.match(proof, /^NIR-/);

function makeMock1200Canvas() {
  const ops = [];
  const ctx = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "16px sans-serif",
    textAlign: "left",
    textBaseline: "top",
    save() {},
    restore() {},
    clearRect() {},
    fillRect(x, y, w, h) { ops.push(["fillRect", x, y, w, h]); },
    strokeRect(x, y, w, h) { ops.push(["strokeRect", x, y, w, h]); },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    stroke() {},
    closePath() {},
    fillText(txt) { ops.push(["fillText", txt]); },
    createLinearGradient() { return { addColorStop() {} }; },
    roundRect() {},
  };
  return { width: 1200, height: 630, _ops: ops, getContext() { return ctx; } };
}

for (const loc of ["en", "ko"]) {
  const canvas = makeMock1200Canvas();
  const out = renderRetirementShareCard(canvas, {
    playerName: "GwangjuLegend",
    clubName: loc === "ko" ? "광주 세이버즈" : "Gwangju Sabers",
    jerseyNumber: 10,
    careerYears: 15,
    careerWar: 68.4,
    hits: 2150,
    hr: 412,
    wins: 0,
    strikeouts: 0,
    tier: "signature",
    isRetiredNumber: true,
    proofCode: proof,
  }, db.visuals.palettesByClubId.kbo_gwangju, loc);
  assert.ok(out && canvas._ops.length > 10);
}

// 6. Full EN/KO i18n parity (0 missing keys) + required v2 keys
function flattenKeys(obj, prefix = "") {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      out.push(...flattenKeys(v, full));
    } else {
      out.push(full);
    }
  }
  return out;
}
const koKeys = new Set(flattenKeys(ko));
const enKeys = new Set(flattenKeys(en));
const missingInEn = [...koKeys].filter((k) => !enKeys.has(k));
const missingInKo = [...enKeys].filter((k) => !koKeys.has(k));
assert.deepEqual(missingInEn, [], `Keys missing in en.js: ${missingInEn.join(", ")}`);
assert.deepEqual(missingInKo, [], `Keys missing in ko.js: ${missingInKo.join(", ")}`);
for (const reqKey of [
  "v2.dreamClub", "v2.retiredPlaque", "v2.shareCard", "v2.weeklyChallenge",
  "v2.careerShop", "v2.clutchModal", "military.option.active_bulk", "military.deferred",
]) {
  assert.ok(enKeys.has(reqKey) && koKeys.has(reqKey), `Missing v2 i18n key ${reqKey}`);
}
assert.equal("police" in ko.military.option, false);
assert.equal("police" in en.military.option, false);

// 7. Zero real-world KBO/MLB club trademarks in src/ or assets/data/
const FORBIDDEN_RE = /\b(KIA Tigers|Samsung Lions|LG Twins|Doosan Bears|Lotte Giants|Hanwha Eagles|SSG Landers|KT Wiz|NC Dinos|Kiwoom Heroes|New York Yankees|Los Angeles Dodgers|Boston Red Sox)\b|기아 타이거즈|삼성 라이온즈|엘지 트윈스|두산 베어스|롯데 자이언츠|한화 이글스|랜더스|키움 히어로즈/;
async function scanDir(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      await scanDir(full);
    } else if (/\.(js|mjs|json)$/.test(ent.name)) {
      const txt = await fs.readFile(full, "utf8");
      const m = txt.match(FORBIDDEN_RE);
      assert.equal(m, null, `Forbidden real-club trademark "${m?.[0]}" in ${full}`);
    }
  }
}
await scanDir(path.join(REPO_ROOT, "src"));
await scanDir(path.join(REPO_ROOT, "assets", "data"));

console.log("M6_LEGACY_I18N_TEST_PASS");
