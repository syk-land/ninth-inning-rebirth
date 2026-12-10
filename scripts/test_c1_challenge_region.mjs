// Regression: weekly weak-team challenge must start the player in the challenge club's region.
import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();
const { state, resetState } = await import("../src/state.js");
const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { REGION_SCHOOL_MAP, startHighSchoolCareer } = await import("../src/systems/career.js");
const { WEEKLY_UNDERDOG_THEMES } = await import("../src/systems/shareAndChallenge.js");
const { createPlayer } = await import("../src/systems/player.js");
const { getTeamPool } = await import("../src/data/teams.js");
const { getLocale } = await import("../src/i18n/index.js");

await ensureMasterDb({ fetchJsonFn: nodeFetchJson });

// Same lookup as regionForClub() in src/views/menu.js
function regionForClub(clubId) {
  for (const [key, info] of Object.entries(REGION_SCHOOL_MAP)) {
    if (info.proTeamIds?.includes(clubId)) return key;
  }
  return "seoul";
}

assert.equal(regionForClub("kbo_changwon"), "busan_gyeongnam");
assert.equal(regionForClub("kbo_daejeon"), "chungcheong");
assert.equal(regionForClub("kbo_busan"), "busan_gyeongnam");

for (const theme of WEEKLY_UNDERDOG_THEMES) {
  const region = regionForClub(theme.clubId);
  resetState();
  state.player = createPlayer({ name: "T", talent: "all_round", favoriteClubId: theme.clubId, region, jerseyNumber: theme.jersey });
  assert.equal(state.player.region, region, theme.id);
  startHighSchoolCareer("T", "all_round", null, () => 0.5);
  const pool = getTeamPool("high", getLocale());
  const school = pool.find((tm) => tm.clubId === state.player.clubId);
  if (region !== "seoul") {
    assert.ok(REGION_SCHOOL_MAP[region].schoolIds.includes(school?.clubId), `${theme.id}: school ${school?.clubId} not in ${region}`);
  }
}
console.log("test_c1_challenge_region: OK");
