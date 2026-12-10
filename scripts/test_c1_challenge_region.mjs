// Regression: weekly underdog challenges prioritize schools in the club's city.
import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();
const { state, resetState } = await import("../src/state.js");
const { ensureMasterDb } = await import("../src/data/dataLoader.js");
const { REGION_SCHOOL_MAP, pickWeeklyChallengeSchool, regionForClub, startHighSchoolCareer } = await import("../src/systems/career.js");
const { WEEKLY_UNDERDOG_THEMES } = await import("../src/systems/shareAndChallenge.js");
const { createPlayer } = await import("../src/systems/player.js");
const { getClubById, getTeamPool } = await import("../src/data/teams.js");

await ensureMasterDb({ fetchJsonFn: nodeFetchJson });

assert.equal(regionForClub("kbo_changwon"), "busan_gyeongnam");
assert.equal(regionForClub("kbo_daejeon"), "chungcheong");
assert.equal(regionForClub("kbo_busan"), "busan_gyeongnam");

const schoolPool = getTeamPool("high", "ko");
for (const theme of WEEKLY_UNDERDOG_THEMES) {
  const region = regionForClub(theme.clubId);
  const { cityKo } = getClubById(theme.clubId);
  const { schoolIds } = REGION_SCHOOL_MAP[region];
  const hasLocalSchool = schoolIds.some((id) => getClubById(id)?.cityKo === cityKo);
  for (const roll of [0, 0.5, 0.99]) {
    const rng = () => roll;
    const schoolId = pickWeeklyChallengeSchool(cityKo, region, schoolPool, rng);
    resetState();
    state.player = createPlayer({ name: "T", talent: "all_round", favoriteClubId: theme.clubId, region, jerseyNumber: theme.jersey });
    startHighSchoolCareer("T", "all_round", schoolId, rng);

    assert.ok(schoolIds.includes(state.player.clubId), `${theme.id}: school outside ${region}`);
    if (hasLocalSchool) assert.equal(getClubById(state.player.clubId).cityKo, cityKo, theme.id);
    if (theme.clubId === "kbo_changwon") assert.equal(state.player.clubId, "hs_yeongnam_04");
  }
}

const region = "busan_gyeongnam";
const schoolId = pickWeeklyChallengeSchool("서울", region, schoolPool, () => assert.fail("fallback should leave the RNG untouched"));
assert.equal(schoolId, null, "a same-city school outside the region must not be chosen");
resetState();
state.player = createPlayer({ name: "T", talent: "all_round", region });
startHighSchoolCareer("T", "all_round", schoolId, () => 0);
assert.ok(REGION_SCHOOL_MAP[region].schoolIds.includes(state.player.clubId));

console.log("test_c1_challenge_region: OK");
