import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";

installTestGlobals();
const { ensureMasterDb } = await import("../src/data/dataLoader.js");
await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
const { state } = await import("../src/state.js");
const { getTeamPool } = await import("../src/data/teams.js");
const { makeOpponentTeam, didPlayerWinFinal } = await import("../src/systems/finals.js");
const { pickClutchScenario } = await import("../src/systems/clutchAtBat.js");
const { t, josa, josaPart, setLocale } = await import("../src/i18n/index.js");

// 1. finals opponent never equals own team, even if the pool is exhausted
state.locale = "ko";
for (const stage of ["high", "univ"]) {
  const pool = getTeamPool(stage, "ko");
  const teams = pool.map((p, i) => ({ id: i, name: p.name, strength: p.strength, isPlayerTeam: i === 0, record: { w: 0, l: 0, t: 0 } }));
  for (let i = 0; i < 50; i++) {
    const opp = makeOpponentTeam(60, { teams }, stage);
    assert.notEqual(opp.name, pool[0].name, `${stage}: opponent equals own team`);
  }
  // pool of one (only my team) → synthetic distinct name
  const solo = [{ id: 0, name: pool[0].name, strength: 60, isPlayerTeam: true, record: { w: 0, l: 0, t: 0 } }];
  const opp = makeOpponentTeam(60, { teams: solo }, stage);
  assert.ok(opp.name && opp.name !== pool[0].name);
}
// win decision is by score, not name
const mk = (name, score, isPlayerTeam) => ({ team: { name, isPlayerTeam }, score });
assert.equal(didPlayerWinFinal({ home: mk("A", 0, true), away: mk("A", 5, false), winner: "A" }), false);
assert.equal(didPlayerWinFinal({ home: mk("A", 7, true), away: mk("A", 5, false), winner: "A" }), true);
assert.equal(didPlayerWinFinal({ home: mk("A", 6, true), away: mk("B", 5, false), winner: "A" }), true);

// 2. NPB clutch picks never return KBO/MLB/sangmu-only scenarios
const banned = /ks_game7|mlb_debut|mlb_callup|pro1_debut|futures_final|ws_game7|world_series|ag_final|rival_derby|drought_breaker/i;
for (const stage of ["npb", "npb2"]) {
  for (const role of ["batter", "pitcher"]) {
    for (const ctx of [{}, { isPostseason: true }, { proSeasons: 0 }, { proSeasons: 5 }]) {
      for (let i = 0; i < 200; i++) {
        const s = pickClutchScenario({ stage, role, ...ctx });
        if (s) assert.ok(!banned.test(s.id), `${stage}/${role}: leaked ${s.id}`);
      }
    }
  }
}
// MLB debut only in MLB; veterans never get debut events
for (let i = 0; i < 200; i++) {
  const s = pickClutchScenario({ stage: "pro1", role: "pitcher", isPostseason: true });
  if (s) assert.ok(!/mlb_debut|ws_game7|world_series/i.test(s.id), `pro1 leaked ${s.id}`);
  const v = pickClutchScenario({ stage: "mlb_1", role: "pitcher", proSeasons: 6 });
  if (v) assert.ok(!/debut|callup/i.test(v.id), `veteran got ${v.id}`);
}

// 3. i18n tournament keys exist (both locales), none raw
for (const loc of ["ko", "en"]) {
  setLocale(loc);
  for (const k of ["npb_cs1", "npb_cs2", "npb_js", "kbo_wc", "kbo_spo", "kbo_po", "kbo_ks", "mlb_wc", "mlb_ds", "mlb_cs", "mlb_ws"]) {
    assert.notEqual(t("tournament." + k), "tournament." + k, `${loc} missing tournament.${k}`);
  }
}
setLocale("ko");
assert.equal(t("tournament.npb_js"), "일본시리즈");

// 4. josa helper
assert.equal(josa("구동훈", "은/는"), "구동훈은");
assert.equal(josa("김서", "은/는"), "김서는");
assert.equal(josa("구동훈", "이/가"), "구동훈이");
assert.equal(josa("민수", "을/를"), "민수를");
assert.equal(josa("구동훈", "와/과"), "구동훈과");
assert.equal(josa("민수", "와/과"), "민수와");
assert.equal(josa("서울", "(으)로"), "서울로");
assert.equal(josa("부산", "(으)로"), "부산으로");
assert.equal(josaPart("컨택", "이/가"), "이");
assert.equal(t("hof.hofDesc", { name: "구동훈", score: 1 }).startsWith("구동훈은 "), true);
assert.equal(t("fa.confirmStay", { team: "신촌 독수리대학교" }).startsWith("신촌 독수리대학교와 "), true);

console.log("test_m16_qa_batch_b: OK");
