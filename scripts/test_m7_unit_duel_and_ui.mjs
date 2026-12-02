import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { installTestGlobals, nodeFetchJson, REPO_ROOT } from "./_test_env.mjs";

installTestGlobals();

const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { getClubById } = await import("../src/data/teams.js");
const { state, resetState } = await import("../src/state.js");
const { createPlayer } = await import("../src/systems/player.js");
const { renderPlayerCardElement } = await import("../src/render/playerCard.js");
const {
  calcMinigameDurationMs,
  evaluateShrinkingTiming,
  getPlayerRatings,
  resolveBatPitch,
  resolvePitcherPitch,
} = await import("../src/render/finalAnim.js");
const { advanceBases } = await import("../src/views/homerunDerby.js");
const {
  IMAGES,
  GENERATED_EMBLEM_IDS,
  GENERATED_ARCHETYPES,
  getClubEmblemAsset,
  getStageStadiumAsset,
  getSpriteAndMaskAssets,
  getIconAsset,
} = await import("../src/assets/manifest.js");

resetState();
state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });

// 1. Asset Manifest Physical File Verification
const assetRelPaths = new Set();
for (const cid of GENERATED_EMBLEM_IDS) assetRelPaths.add(getClubEmblemAsset(cid));
for (const arch of GENERATED_ARCHETYPES) {
  for (const pose of ["card", "action"]) {
    const pair = getSpriteAndMaskAssets(arch, pose);
    assetRelPaths.add(pair.spriteSrc);
    assetRelPaths.add(pair.maskSrc);
  }
}
for (const [stg, stype, fin] of [
  ["high", "open_modern", false],
  ["high", "open_modern", true],
  ["pro2", "open_modern", false],
  ["sangmu", "open_modern", false],
  ["pro1", "open_modern", false],
  ["pro1", "dome", false],
  ["mlb_aa", "open_modern", false],
  ["mlb", "open_modern", false],
]) {
  assetRelPaths.add(getStageStadiumAsset(stg, stype, fin));
}
for (const iconKey of [
  "trait_badge_blue",
  "trait_badge_gold",
  "trait_badge_red",
  "shop_custom_gear",
  "drill_batting",
  "honor_retired_plaque",
]) {
  assetRelPaths.add(getIconAsset(iconKey));
}

assert.equal(IMAGES.titleHero.landscapeSrc, "assets/img/title-hero-landscape.webp");
assetRelPaths.add(IMAGES.titleHero.src);
assetRelPaths.add(IMAGES.titleHero.landscapeSrc);
for (const k of Object.keys(IMAGES)) {
  if (k.startsWith("event")) assetRelPaths.add(IMAGES[k].src);
}

assert.ok(assetRelPaths.size >= 72, `Expected >= 72 manifest assets, got ${assetRelPaths.size}`);
for (const rel of assetRelPaths) {
  const abs = path.resolve(REPO_ROOT, rel.split("?")[0]);
  const st = await fs.stat(abs);
  assert.ok(st.isFile() && st.size > 100, `Missing or empty asset file: ${rel}`);
}

// 2. Shrinking-Circle Timing Math (p = 1.0 = smallest ring = PERFECT)
assert.equal(evaluateShrinkingTiming(1.0, 55), "PERFECT");
assert.equal(evaluateShrinkingTiming(0.96, 55), "PERFECT");
assert.equal(evaluateShrinkingTiming(1.04, 55), "PERFECT");
assert.equal(evaluateShrinkingTiming(0.86, 55), "GOOD");
assert.equal(evaluateShrinkingTiming(1.13, 55), "GOOD");
assert.equal(evaluateShrinkingTiming(0.74, 55), "EARLY");
assert.equal(evaluateShrinkingTiming(1.24, 55), "LATE");
assert.equal(evaluateShrinkingTiming(0.40, 55), "MISS");

// Higher contact/control (180 vs 50) widens timing window
assert.equal(evaluateShrinkingTiming(0.90, 50), "GOOD");
assert.equal(evaluateShrinkingTiming(0.90, 180), "PERFECT");

// Bat minigame duration scaling (low Eye >= 650ms, high Eye = 990ms)
assert.ok(calcMinigameDurationMs("bat", 40, 990) >= 650, "Low Eye batter pitch duration should be >= 650ms");
assert.equal(calcMinigameDurationMs("bat", 200, 990), 990);
assert.equal(calcMinigameDurationMs("pitch", 40, 1080), 540);
assert.equal(calcMinigameDurationMs("pitch", 200, 1080), 1080);

// 3. Player Ratings Lookup (Bug 2 fix: pitcher stuff & nested stats)
const rookiePit = createPlayer({ name: "Ace", talent: "fireball" });
rookiePit.batter = { contact: 42, power: 40, eye: 48, speed: 55, defense: 50 };
rookiePit.pitcher = { velocity: 140, control: 130, breaking: 160, stamina: 90, mental: 85 };
const r = getPlayerRatings(rookiePit);
assert.equal(r.contact, 42);
assert.equal(r.control, 130);
assert.equal(r.stuff, 150);
assert.ok(r.pitches.includes("fastball") && r.pitches.includes("slider"));

// 4. 3-Strike / 4-Ball Batter Rules
const batRatings = { contact: 80, power: 90, eye: 75, control: 55, stuff: 55 };

// 4-Ball Walk progression
let b = 0, s = 0;
for (let i = 1; i <= 3; i++) {
  const res = resolveBatPitch({ action: "take", grade: "TAKE", isStrike: false, balls: b, strikes: s, ratings: batRatings });
  assert.equal(res.callType, "BALL");
  assert.equal(res.balls, i);
  assert.equal(res.paOutcome, null);
  b = res.balls;
}
const walkRes = resolveBatPitch({ action: "take", grade: "TAKE", isStrike: false, balls: b, strikes: s, ratings: batRatings });
assert.equal(walkRes.callType, "BB");
assert.equal(walkRes.balls, 4);
assert.equal(walkRes.paOutcome, "BB");

// Looking 3-Strike progression
b = 0; s = 0;
for (let i = 1; i <= 2; i++) {
  const res = resolveBatPitch({ action: "take", grade: "TAKE", isStrike: true, balls: b, strikes: s, ratings: batRatings });
  assert.equal(res.callType, "STRIKE");
  assert.equal(res.strikes, i);
  assert.equal(res.paOutcome, null);
  s = res.strikes;
}
const lookK = resolveBatPitch({ action: "take", grade: "TAKE", isStrike: true, balls: b, strikes: s, ratings: batRatings });
assert.equal(lookK.callType, "K");
assert.equal(lookK.strikes, 3);
assert.equal(lookK.paOutcome, "K");

// Swinging MISS -> 3-Strike K
const swingMissK = resolveBatPitch({ action: "swing", grade: "MISS", isStrike: true, balls: 1, strikes: 2, ratings: batRatings });
assert.equal(swingMissK.callType, "K");
assert.equal(swingMissK.paOutcome, "K");

// Foul at 2 strikes stays at 2 strikes & never ends PA
const origRand = Math.random;
try {
  Math.random = () => 0.1;
  const foul2S = resolveBatPitch({ action: "swing", grade: "EARLY", isStrike: true, balls: 2, strikes: 2, ratings: batRatings });
  assert.equal(foul2S.callType, "FOUL");
  assert.equal(foul2S.strikes, 2);
  assert.equal(foul2S.paOutcome, null);

  // PERFECT swing on in-zone strike always produces extra-base hit or HR
  for (const val of [0.05, 0.45, 0.92]) {
    Math.random = () => val;
    const perfHit = resolveBatPitch({ action: "swing", grade: "PERFECT", isStrike: true, balls: 0, strikes: 0, ratings: batRatings });
    assert.ok(["2B", "3B", "HR"].includes(perfHit.paOutcome), `Expected extra-base hit, got ${perfHit.paOutcome}`);
  }

  // Pitcher PERFECT release (zone intent, 2 strikes -> K)
  Math.random = () => 0.1;
  const pitK = resolvePitcherPitch({ grade: "PERFECT", intent: "zone", balls: 1, strikes: 2, ratings: r });
  assert.equal(pitK.callType, "K");
  assert.equal(pitK.paOutcome, "K");

  // Pitcher MISS release -> Ball -> BB at 3 balls
  Math.random = () => 0.1;
  const pitBB = resolvePitcherPitch({ grade: "MISS", intent: "zone", balls: 3, strikes: 1, ratings: r });
  assert.equal(pitBB.callType, "BB");
  assert.equal(pitBB.paOutcome, "BB");
} finally {
  Math.random = origRand;
}

// 5. Base-Runner Advancement (Force Walk vs Hit)
assert.deepEqual(advanceBases([false, false, false], 1, true), { bases: [true, false, false], scored: 0 });
assert.deepEqual(advanceBases([true, false, false], 1, true), { bases: [true, true, false], scored: 0 });
assert.deepEqual(advanceBases([false, true, false], 1, true), { bases: [true, true, false], scored: 0 });
assert.deepEqual(advanceBases([true, true, true], 1, true), { bases: [true, true, true], scored: 1 });
assert.deepEqual(advanceBases([true, true, true], 4, false), { bases: [false, false, false], scored: 4 });
assert.deepEqual(advanceBases([true, false, false], 2, false), { bases: [false, true, true], scored: 0 });

// 6. Player Card Handedness Badge Rendering
function makeMockDoc() {
  const mk = (tag) => ({
    tagName: String(tag).toUpperCase(),
    className: "",
    textContent: "",
    attributes: {},
    dataset: {},
    style: { setProperty(k, v) { this[k] = v; } },
    children: [],
    setAttribute(k, v) { this.attributes[k] = String(v); },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener() {},
    width: 0,
    height: 0,
    getContext() {
      return {
        imageSmoothingEnabled: false,
        save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {},
        beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
        closePath() {}, drawImage() {}, fillText() {}, strokeText() {},
        createLinearGradient() { return { addColorStop() {} }; },
      };
    },
  });
  return { createElement: mk };
}

function collectNodes(node, out = []) {
  if (!node || typeof node !== "object") return out;
  out.push(node);
  for (const ch of node.children || []) collectNodes(ch, out);
  return out;
}

const club = getClubById("kbo_busan");
for (const [handKey, expKo, expEn] of [
  ["right", "우투우타", "R/R"],
  ["left", "좌투좌타", "L/L"],
  ["mixed", "우투좌타", "R/L"],
  ["lefty_rb", "좌투우타", "L/R"],
]) {
  const p = createPlayer({ name: "HandTest", talent: "all_round", hand: handKey, favoriteClubId: "kbo_busan" });
  const cardKo = renderPlayerCardElement({ player: p, club, locale: "ko", doc: makeMockDoc(), reducedMotion: true });
  const handNodeKo = collectNodes(cardKo).find((n) => n.dataset?.cardHand === handKey);
  assert.ok(handNodeKo, `Missing ko [data-card-hand='${handKey}']`);
  assert.equal(handNodeKo.textContent, expKo);

  const cardEn = renderPlayerCardElement({ player: p, club, locale: "en", doc: makeMockDoc(), reducedMotion: true });
  const handNodeEn = collectNodes(cardEn).find((n) => n.dataset?.cardHand === handKey);
  assert.ok(handNodeEn, `Missing en [data-card-hand='${handKey}']`);
  assert.equal(handNodeEn.textContent, expEn);
}

console.log("M7_UNIT_DUEL_AND_UI_PASS");
