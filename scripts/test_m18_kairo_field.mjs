import assert from "node:assert/strict";
import { FIELD_POSITIONS, getFieldFencePoint, getStageBackdropTheme, projectField } from "../src/views/kairoStage.js";

const basePath = 27.43;
const corner = basePath / Math.SQRT2;
const home = projectField(0, 0);
const mound = projectField(0, 18.44);
const first = projectField(corner, corner);
const second = projectField(0, corner * 2);
const third = projectField(-corner, corner);
assert.ok(home.y >= 120 && home.y <= 134, "home plate leaves room for the catcher and umpire");
assert.ok(home.y > mound.y && mound.y > second.y, "home, mound and second base should recede into the field");
assert.ok(third.x < home.x && home.x < first.x, "third base is screen-left and first base is screen-right");
assert.ok(home.scale > mound.scale && mound.scale > second.scale, "perspective scales down with field depth");

assert.deepEqual(Object.keys(FIELD_POSITIONS).sort(), ["1B", "2B", "3B", "C", "CF", "LF", "P", "RF", "SS"]);
assert.deepEqual(projectField(...FIELD_POSITIONS.P), mound, "the pitcher starts on the mound");
assert.ok(projectField(...FIELD_POSITIONS.C).y > home.y, "the catcher is behind home plate");
for (const [position, coordinates] of Object.entries(FIELD_POSITIONS)) {
  const { x, y, scale } = projectField(...coordinates);
  assert.ok(x >= 0 && x < 320 && y >= 0 && y < 152, `${position} falls inside the logical canvas`);
  assert.ok(Number.isInteger(x) && Number.isInteger(y) && scale > 0, `${position} has a valid pixel projection`);
}

for (const [angle, distance] of [[-Math.PI / 4, 98], [0, 120], [Math.PI / 4, 98]]) {
  const point = getFieldFencePoint(angle);
  assert.ok(Math.abs(Math.hypot(...point) - distance) < 0.01);
  assert.ok(projectField(...point).y < second.y, "the outfield fence projects above the infield");
}

for (const [stage, park, mode, theme] of [
  ["high", "open_modern", "game", "hs_day"], ["univ", "open_modern", "final", "hs_final_sunset"],
  ["pro2", "open_modern", "game", "futures_day"], ["npb2", "dome", "game", "futures_day"],
  ["pro1", "open_modern", "game", "kbo_night"], ["pro1", "dome", "game", "dome"],
  ["mlb_aaa", "open_modern", "game", "milb_wood"], ["mlb", "open_modern", "game", "mlb_mega"],
  ["sangmu", "open_modern", "game", "military_day"], ["pro1", "dome", "practice", "practice"],
  ["pro1", "dome", "rest", "practice"],
]) {
  assert.equal(getStageBackdropTheme(stage, park, mode), theme);
}
console.log("ok - Kairo field projection, fielder positions, fence distances and backdrop themes");
