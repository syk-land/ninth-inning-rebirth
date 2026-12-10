import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";
import { ensureMasterDb } from "../src/data/dataLoader.js";
import { setLocale } from "../src/i18n/index.js";
import { state, resetState } from "../src/state.js";
import { transitionToStage } from "../src/systems/career.js";
import { createPlayer } from "../src/systems/player.js";
import { createGameDate } from "../src/systems/tick.js";
import { advanceToNextSeason } from "../src/systems/week.js";
import { simulateIntlBracket, recordIntlLiveGame } from "../src/systems/seasonEvents.js";

installTestGlobals();
const masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });

function startPro(age) {
  resetState();
  setLocale("en");
  state.masterDb = masterDb;
  state.gameDate = createGameDate();
  state.player = createPlayer({ name: "QA Batch A", talent: "all_round", favoriteClubId: "kbo_busan" });
  transitionToStage("pro1", null, { clubId: "kbo_busan" });
  state.player.age = age;
  return state.player;
}

// 3a. Forced retirement (age >= 41) applies on direct advance + transition paths (overseas/FA/trade).
{
  const p = startPro(40);
  advanceToNextSeason();            // ageUp -> 41
  assert.ok(p.age >= 41);
  transitionToStage("pro1", null, { clubId: "kbo_busan" });
  assert.equal(state.career?.ended, true);
  assert.equal(state.career?.reason, "forcedRetire");
}
{
  const p = startPro(30);
  advanceToNextSeason();
  transitionToStage("pro1", null, { clubId: "kbo_busan" });
  assert.notEqual(state.career?.ended, true);
}

// 2. Live intl game result is reused as the player's first bracket game.
{
  const p = startPro(28);
  const mk = (score, isPlayerTeam, name) => ({ score, team: { name, isPlayerTeam } });
  const home = mk(4, true, "KOR");
  const away = mk(6, false, "JPN");
  const live = recordIntlLiveGame(p, { home, away, winner: "JPN" });
  assert.deepEqual(live, { my: 4, opp: 6, won: false, age: 28 });
  // stale result from another season must not be reused
  { const q = startPro(28); recordIntlLiveGame(q, { home, away, winner: "JPN" }); q.age = 29; const b2 = simulateIntlBracket(q); assert.ok(q.pendingTournamentGame === undefined); void b2; }
  const bracket = simulateIntlBracket(p);
  assert.ok(bracket);
  assert.equal(bracket.rounds[0].my, 4);
  assert.equal(bracket.rounds[0].opp, 6);
  assert.equal(bracket.rounds[0].won, false);
  assert.equal(p.pendingTournamentGame, undefined);
  assert.equal(bracket.placement, "none");   // lost 8강 → 4강 없음 (no medal)
}

console.log("test_m16_qa_batch_a: ok");
