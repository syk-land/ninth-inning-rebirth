import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();

const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { createPlayer } = await import("../src/systems/player.js");
const { getClubById } = await import("../src/data/teams.js");

const db = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });

const {
  compositePlayerSpriteCanvas,
  renderClubEmblemCanvas,
  resolveHairStyleForStage,
} = await import("../src/render/uniformCompositor.js");

const {
  getCardTierSpec,
  renderPlayerCardElement,
} = await import("../src/render/playerCard.js");

const {
  getClubEmblemAsset,
  getStadiumAsset,
  getArchetypeSpriteAsset,
} = await import("../src/assets/manifest.js");

function makeMockCanvas(width = 256, height = 256) {
  const ops = [];
  const ctx = {
    imageSmoothingEnabled: true,
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    font: "12px monospace",
    textAlign: "left",
    textBaseline: "top",
    save() { ops.push("save"); },
    restore() { ops.push("restore"); },
    clearRect(x, y, w, h) { ops.push(["clearRect", x, y, w, h]); },
    fillRect(x, y, w, h) { ops.push(["fillRect", x, y, w, h, this.fillStyle]); },
    strokeRect(x, y, w, h) { ops.push(["strokeRect", x, y, w, h]); },
    beginPath() { ops.push("beginPath"); },
    moveTo(x, y) { ops.push(["moveTo", x, y]); },
    lineTo(x, y) { ops.push(["lineTo", x, y]); },
    arc() { ops.push("arc"); },
    fill() { ops.push("fill"); },
    stroke() { ops.push("stroke"); },
    closePath() { ops.push("closePath"); },
    drawImage() { ops.push("drawImage"); },
    fillText(txt, x, y) { ops.push(["fillText", txt, x, y]); },
    strokeText(txt, x, y) { ops.push(["strokeText", txt, x, y]); },
    createLinearGradient() { return { addColorStop() {} }; },
  };
  return {
    width,
    height,
    style: {},
    dataset: {},
    _ops: ops,
    getContext() { return ctx; },
  };
}

function makeMockDocument() {
  const mkNode = (tag) => {
    const el = {
      tagName: String(tag).toUpperCase(),
      className: "",
      textContent: "",
      id: "",
      attributes: {},
      dataset: {},
      style: { setProperty(k, v) { this[k] = v; } },
      children: [],
      listeners: {},
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k] ?? null; },
      appendChild(c) { this.children.push(c); return c; },
      addEventListener(evt, fn) { this.listeners[evt] = fn; },
      classList: {
        _set: new Set(),
        add(...xs) { xs.forEach((x) => this._set.add(x)); },
        contains(x) { return this._set.has(x); },
      },
      querySelector() { return null; },
    };
    return el;
  };
  return {
    createElement(tag) {
      if (tag === "canvas") return makeMockCanvas(256, 256);
      return mkNode(tag);
    },
  };
}

// 1. Hair auto-override on high school and sangmu military
assert.equal(resolveHairStyleForStage("long_flow", "high", "none"), "hs_buzz");
assert.equal(resolveHairStyleForStage("long_flow", "sangmu", "none"), "mil_buzz");
assert.equal(resolveHairStyleForStage("long_flow", "pro1", "none"), "long_flow");

// 2. 6-layer composite across all 71 club palettes + home/away + developmental 3-digit numbers
const allClubs = [...db.clubs.all, ...db.clubs.intl];
assert.equal(allClubs.length, 71);
for (const npbClub of db.clubs.npb) {
  assert.ok(db.visuals.palettesByClubId[npbClub.id], `Missing NPB palette for ${npbClub.id}`);
}
const allClubsPlusNpb = [...allClubs, ...db.clubs.npb];
assert.equal(allClubsPlusNpb.length, 83);
const player = createPlayer({ name: "RenderHero", talent: "power", favoriteClubId: "kbo_gwangju" });
player.archetype = "slugger";
player.skinTone = "medium";

for (const club of allClubsPlusNpb) {
  const palette = db.visuals.palettesByClubId[club.id] || {
    primary: club.colors?.primary || "#B91C1C",
    secondary: club.colors?.secondary || "#0F172A",
    accent: club.colors?.accent || "#FACC15",
    uniformPattern: club.colors?.uniformPattern || "solid",
    awayJerseyBase: "#E2E8F0",
    capCrown: club.colors?.primary || "#B91C1C",
    capVisor: club.colors?.secondary || "#0F172A",
    numberFill: club.colors?.accent || "#FACC15",
    numberStroke: "#09090B",
  };

  const homeCanvas = compositePlayerSpriteCanvas({
    player,
    club,
    clubPalette: palette,
    isHome: true,
    jerseyNumber: 7,
    pose: "closeup_chest",
    canvasFactory: makeMockCanvas,
  });
  assert.ok(homeCanvas.width >= 64 && homeCanvas.height >= 64);
  assert.equal(homeCanvas._layersDrawn?.length, 6);
  assert.equal(homeCanvas._numberScale, 1);

  const devCanvas = compositePlayerSpriteCanvas({
    player,
    club,
    clubPalette: palette,
    isHome: false,
    jerseyNumber: 118,
    pose: "fullbody_front",
    canvasFactory: makeMockCanvas,
  });
  assert.equal(devCanvas._numberScale, 0.78);

  const emblem = renderClubEmblemCanvas({ club, palette, canvasFactory: makeMockCanvas });
  assert.ok(emblem._ops.length > 5);
}

// 3. 6 card tiers + reduced motion check
const tierThresholds = [
  { ovr: 60, expected: "normal" },
  { ovr: 82, expected: "rare" },
  { ovr: 115, expected: "special" },
  { ovr: 145, expected: "elite" },
  { ovr: 195, expected: "black" },
  { ovr: 235, expected: "signature" },
];

const mockDoc = makeMockDocument();
const club = getClubById("kbo_gwangju");
for (const { ovr, expected } of tierThresholds) {
  const pTier = createPlayer({ name: `Tier_${expected}`, talent: "contact", favoriteClubId: "kbo_gwangju" });
  for (const k of Object.keys(pTier.batter)) pTier.batter[k] = ovr;
  for (const k of Object.keys(pTier.pitcher)) pTier.pitcher[k] = ovr;
  const spec = getCardTierSpec(pTier, db);
  assert.equal(spec.tier, expected);

  const elReduced = renderPlayerCardElement({
    player: pTier,
    club,
    tierSpec: spec,
    nemesisCount: 2,
    locale: "en",
    doc: mockDoc,
    reducedMotion: true,
  });
  assert.equal(elReduced.dataset.tier, expected);
  assert.equal(elReduced.dataset.tiltEnabled, "0");

  if (spec.cssSpec.maxTiltDeg > 0) {
    const elTilt = renderPlayerCardElement({
      player: pTier,
      club,
      tierSpec: spec,
      nemesisCount: 1,
      locale: "ko",
      doc: mockDoc,
      reducedMotion: false,
    });
    assert.equal(elTilt.dataset.tiltEnabled, "1");
  }
}

// Custom appearance persisted via createPlayer + Signature unlock via object award [{ key: "mvp" }]
const customPlayer = createPlayer({
  name: "CustomStar",
  talent: "contact",
  skinTone: "tan",
  hair: "long_flow",
  accessory: "goggles",
});
assert.equal(customPlayer.skinTone, "tan");
assert.equal(customPlayer.hair, "long_flow");
assert.equal(customPlayer.accessory, "goggles");

const mvpPlayer = createPlayer({ name: "MvpStar", talent: "contact" });
mvpPlayer.awards = [{ key: "mvp", year: 2030 }];
assert.equal(getCardTierSpec(mvpPlayer, db).tier, "signature");

// 4. Asset manifest resolvers
assert.ok(getClubEmblemAsset("kbo_gwangju").includes("kbo_gwangju"));
assert.ok(getStadiumAsset("open_octagon").includes("stadium"));
assert.ok(getArchetypeSpriteAsset("slugger").includes("slugger"));

console.log("M5_UNIFORM_RENDER_TEST_PASS");
