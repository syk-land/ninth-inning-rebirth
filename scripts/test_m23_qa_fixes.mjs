import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";
import { body, MockElement } from "./_weekly_test_env.mjs";
import { ensureMasterDb } from "../src/data/dataLoader.js";
import { t } from "../src/i18n/index.js";
import { state } from "../src/state.js";
import { startHighSchoolCareer } from "../src/systems/career.js";
import { createPlayer } from "../src/systems/player.js";

installTestGlobals();
const { renderWeekly } = await import("../src/views/weekly.js");
const { renderShop } = await import("../src/views/shop.js");
state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
state.player = createPlayer({ name: "Mobile QA", talent: "all_round" });
startHighSchoolCareer("Mobile QA", "all_round", null);
state.settings = { skipFinalsModal: false };
state.season.finished = true;
const root = body.appendChild(new MockElement("main"));
const route = () => {};
const render = () => renderWeekly(root, route);

function showOffseasonResult(result) {
  body.querySelector("[data-modal='offseason']")?.remove();
  state.offseason = { selectedCategory: "intl_tournament", eventKey: "asian_games_run", decided: true, ...result };
  render();
  const dialog = body.querySelector("[data-modal='offseason']").firstChild;
  assert.equal(dialog.firstChild.textContent, t("offseason.summary"));
  return dialog;
}

state.locale = "ko";
const baseChanges = [
  { group: "batter", stat: "eye", delta: 1.5 },
  { group: "meta", stat: "fame", delta: 10 },
  { group: "batter", stat: "contact", delta: 0.1 },
  { group: "batter", stat: "contact", delta: 0.2 },
];
const eventChanges = [
  { group: "meta", stat: "fame", delta: 10 },
  { group: "batter", stat: "eye", delta: -1.5 },
  { group: "batter", stat: "contact", delta: -0.05 },
];
const originalChanges = structuredClone({ baseChanges, eventChanges });
const originalFame = state.player.fame;
const results = showOffseasonResult({ outcomeKind: "great", baseChanges, eventChanges });
const changes = results.querySelector(".offseason-changes");
assert.equal(changes.style.overflowY, undefined);
assert.deepEqual(changes.children.map(row => row.children.map(cell => cell.textContent)), [
  [t("offseason.fame"), "+20"],
  [`${t("weekly.catBatterShort")} ${t("stat.contact")}`, "+0.3"],
]);
assert.deepEqual({ baseChanges, eventChanges }, originalChanges);
assert.equal(state.player.fame, originalFame);
const zero = showOffseasonResult({
  outcomeKind: "ok",
  baseChanges: [{ group: "batter", stat: "eye", delta: 0.1 }, { group: "batter", stat: "eye", delta: 0.2 }],
  eventChanges: [{ group: "batter", stat: "eye", delta: -0.3 }],
});
assert.ok(zero.children.some(el => el.textContent === t("offseason.noChange")));
assert.ok(zero.children.every(el => el.style.overflowY !== "auto"));

for (const [placement, round, outcomeKind, ko, en] of [
  ["gold", "final", "great", "금메달! 정상에 올랐다!", "Gold medal! You took the title!"],
  ["silver", "final", "ok", "은메달 — 결승에서 아쉽게 졌다.", "Silver medal — a tough loss in the final."],
  ["bronze", "bronze", "ok", "동메달 — 메달권에 들었다.", "Bronze medal — you made the podium."],
  ["none", "qf", "bad", "8강에서 탈락… 메달 획득 실패", "Eliminated in the Quarterfinal… No medal."],
  ["none", "sf", "bad", "4강에서 탈락… 메달 획득 실패", "Eliminated in the Semifinal… No medal."],
  ["none", "bronze", "bad", "동메달 결정전에서 탈락… 메달 획득 실패", "Eliminated in the Bronze Match… No medal."],
]) {
  for (const [locale, expected] of [["ko", ko], ["en", en]]) {
    state.locale = locale;
    const rounds = [
      ...(round === "qf" ? [] : [{ round: "qf", my: 4, opp: 3, won: true }]),
      { round, my: 1, opp: 2, won: false },
    ];
    const dialog = showOffseasonResult({
      outcomeKind,
      bracket: { placement, rounds },
    });
    const [headline, flavor] = dialog.children[2].children;
    assert.equal(headline.textContent, expected);
    if (placement === "silver" || placement === "bronze") {
      const medalName = locale === "ko" ? (placement === "silver" ? "은메달" : "동메달") : placement;
      assert.ok(flavor.textContent.includes(medalName));
      assert.match(flavor.textContent, /병역 면제|military service exemption/);
    }
  }
}
body.querySelector("[data-modal='offseason']").remove();
state.offseason = null;

for (const locale of ["ko", "en"]) {
  state.locale = locale;
  for (const [key, fact] of [
    ["wbc", /명성|fame/],
    ["olympics", /동메달|bronze/],
    ["asian_games", /금메달|gold/],
    ["premier12", /12개국|Twelve nations/],
  ]) {
    state.pendingEvents = [{ key, handlerKey: "intlTournamentLive" }];
    render();
    const modal = body.querySelector("[data-modal='seasonEvent']");
    const prompt = modal.querySelector("p").textContent;
    assert.match(prompt, fact);
    assert.match(prompt, /합류하시겠습니까\?|Will you join the national team\?/);
    assert.doesNotMatch(prompt, /차출|call-up/i);
    modal.remove();
  }
}

state.locale = "ko";
state.tickSpeed = 0;
globalThis.requestAnimationFrame = () => {};
const game = {
  home: { team: { name: "My All-Stars", isPlayerTeam: true }, score: 0, innings: Array(14).fill(0) },
  away: { team: { name: "Opposing All-Stars" }, score: 2, innings: [...Array(13).fill(0), 2] },
};
const allStar = {
  key: "all_star", handlerKey: "allStarLive", reasonKo: "타율 .302 · 10홈런 · OPS .963", result: game,
};
state.pendingEvents = [allStar];
render();
const announce = body.querySelector("[data-modal='seasonEvent']");
assert.match(announce.querySelector("p").textContent, /타율\u00a0\.302 · 10홈런 · OPS\u00a0\.963/);
announce.remove();
allStar.status = "playing";
render();
const table = body.querySelector("[data-live='lineScore']");
const headers = () => table.rows[0].children.slice(1).map(cell => cell.textContent);
const regulation = Array.from({ length: 9 }, (_, i) => String(i + 1));
assert.deepEqual(headers(), [...regulation, "R"]);
for (let i = 0; headers().length === 10 && i < 200; i++) await Promise.resolve();
assert.deepEqual(headers(), [...regulation, "10", "R"]);
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(headers().slice(9), ["10", "11", "12", "13", "14", "R"]);
assert.equal(table.querySelector("[data-cell='opp-13']").textContent, "2");
assert.equal(table.querySelector("[data-cell='opp-R']").textContent, "2");
assert.equal(allStar.status, "result");

Object.assign(state.regression, {
  trophyGear: ["TROPHY_30HR_BAT", "TROPHY_15W_BALL"],
  equippedGear: { bat: "TROPHY_30HR_BAT", accessory: "TROPHY_15W_BALL" },
});
renderShop(root, route, { mode: "rebirth", tab: "gear" });
assert.ok(root.querySelector(".rebirth-gear-tab"));
assert.equal(root.querySelector(".shop-stats-strip"), null);
assert.deepEqual(root.querySelectorAll(".gear-bonus-chip").map(chip => chip.textContent), [
  `${t("stat.power")} +3`, `${t("stat.velocity")} +2`, `${t("stat.control")} +2`,
]);
renderShop(root, route, { mode: "rebirth", tab: "cap" });
assert.ok(root.querySelector(".shop-stats-strip"));

console.log("test_m23_qa_fixes: ok");
