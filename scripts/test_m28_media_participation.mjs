import assert from "node:assert/strict";
import { body, MockElement } from "./_weekly_test_env.mjs";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";
import { ensureMasterDb } from "../src/data/dataLoader.js";
import { t } from "../src/i18n/index.js";
import { resetState, state } from "../src/state.js";
import { startHighSchoolCareer, transitionToStage } from "../src/systems/career.js";
import { getPlayerTeam } from "../src/systems/league.js";
import { createPlayer } from "../src/systems/player.js";
import { checkPostseasonAdvance } from "../src/systems/postseason.js";
import { generateMediaReaction } from "../src/systems/seasonEvents.js";
import { createSeededRng } from "../src/systems/shareAndChallenge.js";
import { predictMainBatStart } from "../src/systems/simulator.js";
import { createGameDate } from "../src/systems/tick.js";
import { endWeek } from "../src/systems/week.js";

installTestGlobals();
const db = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
const { renderWeekly } = await import("../src/views/weekly.js");

function setStats(stats, value) {
  for (const key of Object.keys(stats)) stats[key] = value;
}

function startCareer(locale = "ko") {
  resetState();
  state.masterDb = db;
  state.locale = locale;
  state.gameDate = createGameDate();
  Math.random = createSeededRng("career-m28");
  state.player = createPlayer({ name: "Media Rookie", talent: "all_round" });
  startHighSchoolCareer(state.player.name, "all_round", null);
  state.player.position = "3B";
}

function playRegularGame(seed, { batter, power, contact, pitcher = 15, homeOvr = 52, locale = "ko" }) {
  startCareer(locale);
  const home = getPlayerTeam(state.league);
  const away = state.league.teams.find(team => !team.isPlayerTeam);
  state.league.teams = [home, away];
  state.league.schedule[0] = [{ home: home.id, away: away.id }];
  state.season.dayIndex = 5;
  for (const npc of home.roster) setStats(npc[npc.role], homeOvr);
  for (const npc of away.roster) setStats(npc[npc.role], 35);
  setStats(state.player.batter, batter);
  if (power != null) state.player.batter.power = power;
  if (contact != null) state.player.batter.contact = contact;
  setStats(state.player.pitcher, pitcher);
  state.player.gamesSinceLastPitch = pitcher > 15 ? 99 : 0;
  // Season totals should never appear in a single-game story.
  Object.assign(state.player.seasonStats, { h: 99, hr: 33, ip: 30, ipOuts: 90, er: 12 });
  Math.random = createSeededRng(seed);
  return endWeek().results[0].mainPlayer;
}

let main = playRegularGame("bench0", { batter: 15, homeOvr: 90 });
assert.equal(main.batStatus, "none");
assert.equal(main.batterBox.pa, 0);
assert.equal(main.pitchStatus, "none");
assert.equal(state.mediaFeed?.length ?? 0, 0);

main = playRegularGame("bench-power4", { batter: 15, power: 125, contact: 95, homeOvr: 90 });
assert.equal(main.batStatus, "pinchHit");
assert.equal(main.batterBox.pa, 1);
assert.equal(main.batterBox.hr, 1);
assert.equal(state.mediaFeed?.length ?? 0, 0);

main = playRegularGame("bat0", { batter: 95 });
assert.equal(main.batStatus, "starter");
assert.equal(main.batterBox.h, 0);
assert.ok(main.batterBox.pa >= 4);
assert.equal(state.mediaFeed?.length ?? 0, 0);

main = playRegularGame("bat2", { batter: 95 });
assert.equal(main.batterBox.h, 2);
assert.equal(main.batterBox.hr, 1);
assert.equal(state.mediaFeed.length, 1);
assert.match(state.mediaFeed[0].headline, /2안타 1홈런 4타점/);
assert.match(state.mediaFeed[0].subhead, /2안타 1홈런 4타점/);
assert.doesNotMatch(state.mediaFeed[0].subhead, /99안타|33홈런/);

main = playRegularGame("pitch2", { batter: 95, pitcher: 100, locale: "en" });
assert.equal(main.batterBox.h, 1);
assert.equal(main.pitcherBox.w, 1);
assert.equal(main.pitcherBox.ipOuts, 24);
assert.equal(state.mediaFeed.length, 1);
assert.match(state.mediaFeed[0].headline, /8 IP, 0 ER \(W\)/);
assert.doesNotMatch(state.mediaFeed[0].subhead, /38 IP|12 ER/);

main = playRegularGame("quality16", { batter: 15, pitcher: 100, homeOvr: 45 });
assert.equal(main.pitcherBox.w, 0);
assert.equal(main.pitcherBox.ipOuts, 27);
assert.equal(main.pitcherBox.er, 1);
assert.equal(state.mediaFeed.length, 1);
assert.match(state.mediaFeed[0].headline, /9이닝 1자책점/);
assert.doesNotMatch(state.mediaFeed[0].subhead, /승리/);

const templatesById = new Map(db.events.mediaTemplates.map(tpl => [tpl.id, tpl]));
state.regression = { runs: 3 };
const gameMediaCategories = [
  "hs_monster", "university_performance", "draft_developmental", "win_streak_drought_end",
  "military_sangmu_exempt", "npb_performance", "mlb_posting_callup",
];
const eventClaims = /우승|제패|정상 등극|한국시리즈|MVP|시상식|드래프트|\d+연승|가을야구|왕조|스토브리그|병역특례|포스팅|championship|draft|playoffs|streak|posting|call-up/i;
for (const category of [...gameMediaCategories, "fallback_test", "fa_transfer_oneclub"]) {
  for (const [locale, statValue] of [["ko", "2안타 1홈런"], ["en", "2 H, 1 HR"]]) {
    const rng = createSeededRng(`${category}-${locale}`);
    const seen = new Set();
    for (let i = 0; i < 100; i++) {
      const item = generateMediaReaction(category, { playerName: "Rookie", clubName: "Titans", statValue }, locale, rng);
      assert.equal(templatesById.get(item.id)?.eventOnly ?? false, false, item.id);
      assert.ok(templatesById.has(item.id), item.id);
      assert.equal(item.category, gameMediaCategories.includes(category) ? category : "milestone");
      assert.doesNotMatch(item.headline, eventClaims);
      assert.ok(item.headline.includes("Rookie") && item.headline.includes("Titans") && item.headline.includes(statValue));
      seen.add(item.headline);
    }
    assert.ok(seen.size >= 3, `${category} / ${locale}`);
  }
}
const winStory = generateMediaReaction("hs_tournament_win", { playerName: "Rookie" }, "ko", () => 0);
assert.equal(templatesById.get(winStory.id)?.eventOnly, true);
assert.match(winStory.headline, /전국 정상 등극/);

const root = body.appendChild(new MockElement("main"));
const render = () => {
  root.replaceChildren(new MockElement("div", { keep: "weekly-dashboard" }));
  renderWeekly(root, () => {}, { fromTick: true });
};
const modal = key => body.querySelector(`[data-modal='${key}']`);
const roleLine = key => modal(key).querySelector("[data-game-role]").textContent;
const intro = key => modal(key).querySelector("[data-live-intro]").textContent;
function play(key, buttonKey) {
  const button = modal(key).querySelectorAll("button").find(node => node.textContent === t(buttonKey));
  assert.ok(button, buttonKey);
  button.click();
}
function dismiss(key) {
  const backdrop = modal(key);
  backdrop.remove();
  backdrop.dispatchEvent(new Event("nir:modal-close"));
}
const inningRange = /회|inning|\[Inn|\[\d/i;

for (const [locale, batter, expectedRole, expectedIntro, starts] of [
  ["ko", 15, "벤치 대기", /벤치 대기$|결장$/, false],
  ["ko", 125, "포지션: 3루수 · 선발 출전 · 투수 미출전", /선발 출전$/, true],
  ["en", 15, "On the bench", /On the bench$|Absent$/, false],
]) {
  startCareer(locale);
  const myTeam = getPlayerTeam(state.league);
  setStats(state.player.batter, batter);
  const opponent = state.league.teams.find(team => !team.isPlayerTeam);
  state.pendingFinal = { tournamentKey: "gold_lion", status: "announce", opponent, rolesPreroll: { bat: true, pitch: false } };
  assert.equal(predictMainBatStart(myTeam, state.player), starts);
  render();
  assert.equal(roleLine("final"), expectedRole);
  assert.doesNotMatch(roleLine("final"), inningRange);
  play("final", "weekly.btnStartFinal");
  assert.equal(state.pendingFinal.result.mainPlayer.batStatus === "starter", starts);
  assert.match(intro("final"), expectedIntro);
  assert.doesNotMatch(intro("final"), inningRange);
  dismiss("final");
}

startCareer();
const myTeam = getPlayerTeam(state.league);
const healthyBatters = myTeam.roster.filter(npc => npc.role === "batter");
for (const npc of healthyBatters) setStats(npc.batter, 70);
setStats(state.player.batter, 70);
assert.equal(predictMainBatStart(myTeam, state.player), false, "NPCs win ties at the lineup cutoff");
for (const npc of healthyBatters.slice(8)) npc.injury = { weeksLeft: 1 };
assert.equal(predictMainBatStart(myTeam, state.player), true, "Injured teammates are excluded from the ranking");

startCareer();
transitionToStage("pro1");
setStats(state.player.batter, 255);
state.player.gamesSinceLastPitch = 0;
getPlayerTeam(state.league).record.w = 95;
state.pendingPostseason = checkPostseasonAdvance(state.player, state.league);
state.season.finished = true;
render();
assert.match(roleLine("postseason"), /선발 출전/);
play("postseason", "postseason.btnPlay");
assert.match(intro("postseason"), /선발 출전$/);
assert.doesNotMatch(intro("postseason"), inningRange);
dismiss("postseason");

startCareer();
transitionToStage("pro1");
setStats(state.player.batter, 10);
state.player.gamesSinceLastPitch = 0;
state.pendingEvents = [{ key: "all_star", handlerKey: "allStarLive", year: state.gameDate.year }];
render();
assert.equal(roleLine("seasonEvent"), "벤치 대기");
play("seasonEvent", "seasonEvent.allStarBtnPlay");
assert.notEqual(state.pendingEvents[0].result.mainPlayer.batStatus, "starter");
assert.match(intro("seasonEvent"), /벤치 대기$|결장$/);
assert.doesNotMatch(intro("seasonEvent"), inningRange);
dismiss("seasonEvent");

startCareer();
state.season.finished = true;
state.offseason = {
  selectedCategory: "intl_tournament", eventKey: "asian_games_run", decided: false,
  bracket: { awaitingFinal: true, rounds: [], finalOpponent: "jp" },
  finalGame: {
    home: { team: { name: "National Team", isPlayerTeam: true }, score: 3, innings: [3] },
    away: { team: { name: "Japan" }, score: 0, innings: [0] },
    winner: "National Team",
    mainPlayer: { batStatus: "pinchRun", pitchStatus: "starter", roles: { bat: true, pitch: true } },
  },
};
render();
assert.equal(roleLine("offseason"), "벤치 대기 · 투수 등판");
assert.match(intro("offseason"), /벤치 대기 · 투수 등판$/);
assert.doesNotMatch(intro("offseason"), inningRange);
dismiss("offseason");

console.log("test_m28_media_participation: ok");
