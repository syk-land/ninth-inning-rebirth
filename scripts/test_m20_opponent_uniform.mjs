import assert from "node:assert/strict";
import { nodeFetchJson } from "./_test_env.mjs";
import { ensureMasterDb } from "../src/data/dataLoader.js";
import { getClubById, opponentUniformColors } from "../src/data/teams.js";

await ensureMasterDb({ fetchJsonFn: nodeFetchJson });

assert.deepEqual(opponentUniformColors(getClubById("kbo_gwangju")), {
  primary: "#B91C1C",
  secondary: "#0F172A",
});
assert.deepEqual(opponentUniformColors({ colors: { primary: "#aBc", secondary: "#01ef90" } }), {
  primary: "#AABBCC",
  secondary: "#01EF90",
});
assert.deepEqual(opponentUniformColors({ colors: { primary: "#123456", secondary: "#0f9" } }), {
  primary: "#123456",
  secondary: "#00FF99",
});

for (const team of [
  undefined,
  null,
  {},
  { colors: null },
  { colors: { primary: "#123456" } },
  { colors: { primary: "red", secondary: "#123456" } },
  { colors: { primary: "#123456", secondary: "#abcd" } },
  { colors: { primary: "#123456", secondary: "#ggg" } },
  { colors: { primary: "#123456", secondary: 123456 } },
]) {
  assert.equal(opponentUniformColors(team), null);
}

console.log("M20 opponent uniform tests passed");
