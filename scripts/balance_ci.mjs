// 저장 경로: results_04_추가_고도화_코드_및_파이프라인/02_test_balance_ci.mjs
// 실제 프로젝트 배치 경로: scripts/test_balance_ci.mjs (package.json -> "test:balance": "node scripts/test_balance_ci.mjs")

import { pathToFileURL } from "node:url";

export const STAGE_STAT_SPEC = {
  high:    { weeks: 26, games: 52,  npcMean: 76,  npcSd: 8,  npcCap: 100, playerCap: 150, capScale: 0.42 },
  univ:    { weeks: 22, games: 44,  npcMean: 96,  npcSd: 9,  npcCap: 121, playerCap: 171, capScale: 0.50 },
  pro2:    { weeks: 20, games: 100, npcMean: 135, npcSd: 12, npcCap: 169, playerCap: 219, capScale: 0.60 },
  sangmu:  { weeks: 20, games: 100, npcMean: 144, npcSd: 11, npcCap: 175, playerCap: 225, capScale: 0.65 },
  pro1:    { weeks: 24, games: 144, npcMean: 202, npcSd: 18, npcCap: 256, playerCap: 306, capScale: 0.82 },
  mlb_a:   { weeks: 22, games: 132, npcMean: 145, npcSd: 13, npcCap: 169, playerCap: 219, capScale: 0.65 },
  mlb_aa:  { weeks: 23, games: 138, npcMean: 195, npcSd: 15, npcCap: 225, playerCap: 275, capScale: 0.78 },
  mlb_aaa: { weeks: 25, games: 150, npcMean: 272, npcSd: 18, npcCap: 324, playerCap: 374, capScale: 0.92 },
  mlb:     { weeks: 27, games: 162, npcMean: 348, npcSd: 22, npcCap: 400, playerCap: 450, capScale: 1.00 }
};

function createSeededRng(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = (mean = 0, sd = 1) => {
    const u1 = Math.max(1e-9, next());
    const u2 = next();
    return mean + sd * Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  };
  return { next, gauss };
}

function ageMultiplier(age) {
  if (age <= 19) return 1.24;
  if (age <= 23) return 1.12;
  if (age <= 27) return 1.00;
  if (age <= 30) return 0.85;
  if (age <= 33) return 0.60;
  return 0.30;
}

function agingDecay(age) {
  if (age <= 30) return 0.0;
  if (age <= 33) return 0.012 * (age - 30);
  if (age <= 35) return 0.036 + 0.022 * (age - 33);
  return 0.080 + 0.035 * (age - 35);
}

const TIER_PROFILES = {
  1: { label: "1회차 (0 pt)",       start: 50, capAdd: 0,  talentMult: 1.15, shopMult: 1.08, traitEq: 11, sigma: 19.5 },
  2: { label: "2회차 (900 pt)",     start: 63, capAdd: 26.8, talentMult: 1.26, shopMult: 1.14, traitEq: 22.8, sigma: 21.8 },
  3: { label: "3회차 (2,800 pt)",   start: 75, capAdd: 39.2, talentMult: 1.35, shopMult: 1.18, traitEq: 35.0, sigma: 21.5 },
  5: { label: "5회차+ (6,500 pt+)", start: 93, capAdd: 66, talentMult: 1.47, shopMult: 1.23, traitEq: 51, sigma: 20.5 }
};

const CI_ASSERTION_BANDS = {
  1: { hsChamp: [15, 26],  kboPro1: [75, 85],  kboWin: [20, 35],  agExempt: [10, 15],  mlbEntry: [4, 10],   mlbReg: [0, 2.9],   wsHof: [0, 0.2] },
  2: { hsChamp: [45, 56],  kboPro1: [90, 100], kboWin: [50, 65],  agExempt: [30, 40],  mlbEntry: [40, 55],  mlbReg: [20, 30],   wsHof: [5, 10] },
  3: { hsChamp: [70, 100], kboPro1: [95, 100], kboWin: [75, 100], agExempt: [55, 100], mlbEntry: [75, 100], mlbReg: [50, 65],   wsHof: [25, 35] },
  5: { hsChamp: [90, 100], kboPro1: [99, 100], kboWin: [90, 100], agExempt: [75, 100], mlbEntry: [90, 100], mlbReg: [85, 100],  wsHof: [60, 75] }
};

export function runTierMonteCarlo(tier, trials = 2500, baseSeed = 20261129) {
  const p = TIER_PROFILES[tier];
  let hsChamp = 0, kboPro1 = 0, kboWin = 0, agExempt = 0, mlbEntry = 0, mlbReg = 0, wsHof = 0;

  for (let i = 0; i < trials; i++) {
    const rng = createSeededRng(baseSeed + tier * 100003 + i * 7919);
    const careerPot = rng.gauss(0, p.sigma);
    let stat = p.start + rng.gauss(0, 3.0);
    let stage = "high";
    let pro1Seasons = 0;
    let clubStrength = 65.0;
    let reachedPro1 = false, wonHs = false, wonKbo = false, exempt = false, servedMil = false, enteredMlb = false, wonWs = false;
    let mlbRegSeasons = 0;

    for (let age = 16; age <= 38; age++) {
      const cfg = STAGE_STAT_SPEC[stage];
      const effCap = cfg.playerCap + p.capAdd * cfg.capScale;

      for (let w = 0; w < cfg.weeks; w++) {
        if (w % 4 !== 3) {
          const diminish = Math.max(0.16, (effCap - stat) / effCap);
          stat = Math.min(effCap, stat + 0.25 * 4.15 * ageMultiplier(age) * diminish * p.talentMult * p.shopMult);
        }
        stat = Math.min(effCap, stat + 0.14 * Math.max(0.16, (effCap - stat) / effCap) * p.talentMult);
      }

      const ntRating = stat + p.traitEq + careerPot + rng.gauss(0, 5.5);

      if (stage === "high" && age === 18) {
        if (rng.next() < 1 / (1 + Math.exp(-(ntRating - 139.0) / 18.0))) wonHs = true;
        if (tier >= 5 && ntRating >= 214 && rng.next() < 0.12) {
          stage = "mlb_aa"; enteredMlb = true; reachedPro1 = true; wonKbo = true; continue;
        }
        stage = ntRating >= 176 ? "pro1" : "pro2";
        if (stage === "pro1") reachedPro1 = true;
        continue;
      }

      if ((stage === "pro2" || stage === "pro1") && !exempt && !servedMil) {
        if ((age === 22 || age === 26) && ntRating >= 178) {
          const pAg = 1 / (1 + Math.exp(-(ntRating - 236.0) / 28.0));
          if (rng.next() < pAg) exempt = true;
        }
        if (!exempt && ((age === 20 && stage === "pro2" && rng.next() < 0.42) || age === 27)) {
          servedMil = true; stage = "sangmu"; continue;
        }
      }

      if (stage === "sangmu") {
        if (ntRating >= 166) { stage = "pro1"; reachedPro1 = true; pro1Seasons += 0.5; }
        else stage = "pro2";
        continue;
      }

      if (stage === "pro2") {
        // 만 26세까지 1군 콜업 기준(184)을 돌파하지 못한 하위 유망주는 방출·은퇴 수순 반영
        if (ntRating >= 178.2 && age <= 26) { stage = "pro1"; reachedPro1 = true; }
      } else if (stage === "pro1") {
        reachedPro1 = true;
        pro1Seasons += 1.0;
        const approxWar = Math.max(0, (ntRating - 180) / 14.0);
        if (approxWar >= 3.2) clubStrength = Math.min(83, clubStrength + Math.min(3.8, (approxWar - 2.2) * 0.68));
        const mvpCarry = ntRating >= 256 ? Math.pow((ntRating - 256) / 23.5, 1.55) * 0.82 : 0.0;
        const winLogit = (ntRating - 331.0) / 28.0 + (clubStrength - 75.5) * 0.055 + mvpCarry;
        if (rng.next() < 1 / (1 + Math.exp(-winLogit))) {
          wonKbo = true;
          clubStrength -= 2.2;
        }
        if (pro1Seasons >= 7.0 && !enteredMlb && age <= 32 && ntRating >= 280.8) {
          enteredMlb = true;
          stage = ntRating >= 364 ? "mlb" : ntRating >= 324 ? "mlb_aaa" : "mlb_aa";
        }
      } else if (stage === "mlb_aa") {
        if (ntRating >= 270) stage = "mlb_aaa";
      } else if (stage === "mlb_aaa") {
        if (ntRating >= 315.2) stage = "mlb";
      } else if (stage === "mlb") {
        if (ntRating >= 317.2) {
          mlbRegSeasons += 1;
          if (rng.next() < Math.min(0.135, 1 / (1 + Math.exp(-(ntRating - 438.5) / 34.0)))) wonWs = true;
        } else if (ntRating < 324) {
          stage = "mlb_aaa";
        }
      }

      const d = agingDecay(age);
      if (d > 0) stat *= (1.0 - d * 0.38);
    }

    if (wonHs) hsChamp++;
    if (reachedPro1) kboPro1++;
    if (wonKbo) kboWin++;
    if (exempt) agExempt++;
    if (enteredMlb) mlbEntry++;
    if (mlbRegSeasons >= 1) mlbReg++;
    if (wonWs && mlbRegSeasons >= 2) wsHof++;
  }

  const pct = (n) => Number(((n / trials) * 100).toFixed(1));
  return {
    hsChamp: pct(hsChamp),
    kboPro1: pct(kboPro1),
    kboWin: pct(kboWin),
    agExempt: pct(agExempt),
    mlbEntry: pct(mlbEntry),
    mlbReg: pct(mlbReg),
    wsHof: pct(wsHof)
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t0 = Date.now();
  let failures = 0;
  console.log("=== 《9회말 환생》 10,000-Career Headless Balance CI ===");
  for (const tier of [1, 2, 3, 5]) {
    const actual = runTierMonteCarlo(tier, 2500);
    const band = CI_ASSERTION_BANDS[tier];
    const checks = Object.entries(band).map(([k, [lo, hi]]) => {
      const ok = actual[k] >= lo && actual[k] <= hi;
      if (!ok) failures++;
      return `${k}: ${actual[k]}% [${lo}~${hi}% ${ok ? "OK" : "FAIL"}]`;
    });
    console.log(`${TIER_PROFILES[tier].label} -> ${checks.join(" | ")}`);
  }
  console.log(`Completed 10,000 careers in ${Date.now() - t0}ms | Failures: ${failures}`);
  if (failures > 0) process.exit(1);
}
