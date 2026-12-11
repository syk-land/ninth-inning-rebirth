import assert from "node:assert/strict";
import { installTestGlobals, nodeFetchJson } from "./_test_env.mjs";
import { body, MockElement } from "./_weekly_test_env.mjs";
import { ensureMasterDb } from "../src/data/dataLoader.js";
import { t } from "../src/i18n/index.js";
import { state } from "../src/state.js";
import { evaluateMetaAchievements } from "../src/systems/achievements.js";
import { startHighSchoolCareer } from "../src/systems/career.js";
import { createPlayer } from "../src/systems/player.js";
import { formatKoreanMoney } from "../src/systems/economy.js";

installTestGlobals();
state.masterDb = await ensureMasterDb({ fetchJsonFn: nodeFetchJson });
state.locale = "ko";
state.player = createPlayer({ name: "안찬혁", talent: "all_round" });
startHighSchoolCareer("안찬혁", "all_round", null);
state.season.finished = true;
const player = state.player;

document.getElementById = id => body.querySelector(`#${id}`);
const { renderWeekly } = await import("../src/views/weekly.js");
const { renderShop } = await import("../src/views/shop.js");
const root = body.appendChild(new MockElement("main"));
const render = () => renderWeekly(root, () => {});
const getStat = (grid, label) => grid.children.find(cell => cell.firstChild.textContent === t(label));

for (const [stats, expected] of [
  [{ ab: 0, h: 0, tb: 0 }, "-"],
  [{ ab: 1000, h: 163, tb: 230 }, ".393"],
  [{ ab: 3, h: 1, tb: 1 }, ".667"],
  [{ ab: 1000, h: 300, tb: 723 }, "1.023"],
  [{ ab: 4, h: 2, tb: 5 }, "1.750"],
  [{ ab: 4, h: 2, tb: 5, hbp: 1, sf: 2 }, "1.679"],
]) {
  Object.assign(player.seasonStats, stats);
  render();
  const ops = getStat(root.querySelector(".stat-card-grid"), "weekly.statOps");
  assert.equal(ops.children[1].textContent, expected);
}
console.log("PASS m27 season OPS formatting and calculation");

for (const [amount, expected] of [
  [0, "0만원"],
  [9999, "9,999만원"],
  [10000, "1억원"],
  [26000, "2억 6,000만원"],
  [30000, "3억원"],
]) {
  assert.equal(formatKoreanMoney(amount), expected);
}

for (const [locale, balance, expected] of [
  ["ko", 26000, "2억 6,000만원"],
  ["ko", 30000, "3억원"],
  ["en", 26000, "260,000K KRW"],
]) {
  state.locale = locale;
  player.money = balance;
  renderShop(root, () => {}, { mode: "career" });
  const cashBar = root.querySelector(".shop-header-panel").lastElementChild;
  assert.ok(cashBar.html.includes(`<strong>${expected}</strong>`));
}
state.locale = "ko";
console.log("PASS m27 Korean money formatting");

const careerHigh = label => {
  render();
  const summary = root.querySelector(".season-end-grid").children[0];
  const heading = summary.querySelectorAll("h3").find(el => el.textContent === t("weekly.careerHigh"));
  return getStat(heading.parentElement.children[1], label).children.slice(1).map(el => el.textContent);
};
const careerEra = () => careerHigh("weekly.statEra");
player.seasonStats.hr = 0;
assert.deepEqual(careerHigh("weekly.statHr"), [0, t("stage.high")]);
player.careerHistory = [
  { stage: "high", stats: { ip: 10, er: 4 } },
  { stage: "mlb", stats: { ipOuts: 186, er: 70 } },
];
Object.assign(player.seasonStats, { ipOuts: 29, ip: 10, er: 0 });
assert.deepEqual(careerEra(), ["3.60", t("stage.high")]);
Object.assign(player.seasonStats, { ipOuts: 30, ip: 10, er: 3 });
assert.deepEqual(careerEra(), ["2.70", t("stage.high")]);
player.careerHistory = [];
Object.assign(player.seasonStats, { ipOuts: 29, ip: 29 / 3, er: 0 });
assert.deepEqual(careerEra(), ["-"]);
Object.assign(player.seasonStats, { ipOuts: 30, ip: 10, er: 0 });
assert.deepEqual(careerEra(), ["0.00", t("stage.high")]);
console.log("PASS m27 career-high ERA minimum and 10 IP cutoff");

for (const [locale, expected] of [
  ["ko", "🏆 RP +150 · 프로 1군 데뷔"],
  ["en", "🏆 RP +150 · Pro 1st-Team Debut"],
]) {
  state.locale = locale;
  state.regression = { runs: 0, balance: 0, totalEarned: 0, unlockedItems: [], trophyGear: [] };
  evaluateMetaAchievements(state.regression, { stage: "pro1" });
  assert.equal(state.log[0].msg, expected);
}
console.log("PASS m27 bilingual achievement ticker");
