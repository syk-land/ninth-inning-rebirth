import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { installTestGlobals } from "./_test_env.mjs";

installTestGlobals();
const { setLocale, t } = await import("../src/i18n/index.js");
const readSource = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const css = readSource("../styles/main.css");
const coarseBlocks = [...css.matchAll(/@media\s*\(pointer:\s*coarse\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)];
const coarseRules = coarseBlocks.flatMap(([, block]) => [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)]);
for (const [selector, dimension] of [
  ["button", "height"],
  ["select", "height"],
  ['[role="tab"]', "height"],
  [".topbar button", "height"],
  [".topbar button", "width"],
]) {
  const minimum = new RegExp(`\\bmin-${dimension}\\s*:\\s*(\\d+)px`);
  assert.ok(coarseRules.some(([, selectors, declarations]) =>
    selectors.split(",").some((part) => part.trim() === selector)
      && Number(declarations.match(minimum)?.[1]) >= 40),
  `${selector} must have a coarse-pointer minimum ${dimension} of 40px`);
}

setLocale("ko");
assert.match(t("hof.regularDesc", { name: "김민수", score: 42 }), /^김민수의 커리어가 막을 내린다/);
assert.match(t("hof.retiredJerseyDesc", { name: "김민수", score: 42 }), /^김민수의 등번호/);

for (const [team, withTeam, toTeam] of [
  ["부산", "부산과", "부산으로"],
  ["경기", "경기와", "경기로"],
  ["서울", "서울과", "서울로"],
]) {
  assert.equal(t("trade.btnAccept", { team }), `수락 (${toTeam} 이적)`);
  assert.match(t("fa.desc", { team }), new RegExp(`^${withTeam}의 4년 계약`));
  assert.equal(t("fa.btnStay", { team }), `${withTeam} 4년 재계약 (잔류)`);
  assert.equal(t("fa.confirmLeave", { team }), `${toTeam} 이적(4년 계약)하시겠습니까?`);
}
assert.doesNotMatch(readSource("../src/i18n/ko.js"), /\{\w+\}\s*[이가와과을를은는]?\((?:가|과|를|는|으)\)/u);

setLocale("en");
assert.equal(t("menu.quickStartBtn"), "▶ Play Now (Quick Start)");
test("English step 1 uses the Quick Start button label", () => {
  const tutorial = readSource("../src/views/tutorial.js");
  const stepOne = tutorial.split('id: "menu_start",')[1].split('id: "create_club",')[0];
  assert.ok(stepOne.includes(`[${t("menu.quickStartBtn")}]`));
});

console.log("test_m17_qa_batch_c: OK");
