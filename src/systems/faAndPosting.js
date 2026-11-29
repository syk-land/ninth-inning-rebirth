// 2025-2026 KBO FA Registration Days (145/season rollover), A/B/C Grade Classification
// (excluding multi-year non-FA contracts), Pre-FA Extension, MLB Posting Fee, & 2nd Draft.

import { getTeamPool, getClubById } from "../data/teams.js";
import { getLocale } from "../i18n/index.js";

export function updateFaRegistrationDays(player, daysOnPro1Roster, ilDays = 0, intlBonusDays = 0) {
  if (!player) return { kboQualifiedSeasons: 0, isFaEligible: false };
  const recognizedDays = Math.max(0, Number(daysOnPro1Roster ?? 0))
    + Math.min(30, Math.max(0, Number(ilDays ?? 0)))
    + Math.max(0, Number(intlBonusDays ?? 0));

  player.kboQualifiedSeasons = Number(player.kboQualifiedSeasons ?? 0);
  player.bankedPartialFaDays = Number(player.bankedPartialFaDays ?? 0);
  let seasonsAdded = 0;

  if (recognizedDays >= 145) {
    seasonsAdded += 1;
    player.kboQualifiedSeasons += 1;
  } else {
    player.bankedPartialFaDays += recognizedDays;
    while (player.bankedPartialFaDays >= 145) {
      seasonsAdded += 1;
      player.kboQualifiedSeasons += 1;
      player.bankedPartialFaDays -= 145;
    }
  }

  if ((player.faCount ?? 0) > 0 && seasonsAdded > 0) {
    player.kboQualifiedSeasonsSinceLastFa = Number(player.kboQualifiedSeasonsSinceLastFa ?? 0) + seasonsAdded;
  }

  const requiredSeasons = player.enteredViaUniv ? 7 : 8;
  player.isFaEligible = (player.faCount ?? 0) > 0
    ? (player.kboQualifiedSeasonsSinceLastFa ?? 0) >= 4
    : player.kboQualifiedSeasons >= requiredSeasons;

  return {
    kboQualifiedSeasons: player.kboQualifiedSeasons,
    bankedPartialFaDays: player.bankedPartialFaDays,
    isFaEligible: player.isFaEligible,
  };
}

function getRankDescending(myVal, values) {
  const sorted = [...values].sort((a, b) => b - a);
  const idx = sorted.findIndex((v) => v <= myVal);
  return idx === -1 ? sorted.length + 1 : idx + 1;
}

// 2025.01 KBO Board Revision: non-FA multi-year contracted players are excluded from grade ranking pools.
export function classifyFaGrade(player, leagueSalaryEntries = []) {
  if (!player) return "C";
  if ((player.age ?? 0) >= 35 || (player.faCount ?? 0) >= 2) return "C";

  const eligible = (leagueSalaryEntries ?? []).filter((e) => !e.isMultiYearContract);
  const clubSalaries = eligible
    .filter((e) => !player.clubId || e.clubId === player.clubId)
    .map((e) => Number(e.salary ?? 0));
  const allSalaries = eligible.map((e) => Number(e.salary ?? 0));

  const mySal = Number(player.salary ?? 3000);
  if (!clubSalaries.includes(mySal)) clubSalaries.push(mySal);
  if (!allSalaries.includes(mySal)) allSalaries.push(mySal);

  const clubRank = getRankDescending(mySal, clubSalaries);
  const leagueRank = getRankDescending(mySal, allSalaries);

  if (clubRank <= 3 && leagueRank <= 30) return "A";
  if (clubRank <= 10 && leagueRank <= 60) return "B";
  return "C";
}

export function offerPreFaMultiYearExtension(player, club = null) {
  if (!player || player.stage !== "pro1") return null;
  const required = player.enteredViaUniv ? 7 : 8;
  const rem = required - (player.kboQualifiedSeasons ?? 0);
  if (rem !== 1 || player.isMultiYearContract) return null;

  const baseSal = Math.max(8000, Number(player.salary ?? 8000));
  return {
    years: 5,
    annualSalaryManWon: Math.round(baseSal * 1.45),
    signingBonusManWon: Math.round(baseSal * 2.5),
    clubId: player.clubId,
    clubName: club?.name ?? player.teamName,
  };
}

export function acceptPreFaMultiYearExtension(player, offer) {
  if (!player || !offer) return false;
  player.isMultiYearContract = true;
  player.contract = { yearsLeft: offer.years ?? 5, isMultiYear: true };
  player.salary = offer.annualSalaryManWon;
  player.money = (player.money ?? 0) + (offer.signingBonusManWon ?? 0);
  player.clubTrust = Math.min(100, (player.clubTrust ?? 50) + 15);
  return true;
}

export function calcPostingFeeUsdMan(totalContractUsdMan) {
  const total = Math.max(0, Number(totalContractUsdMan ?? 0));
  if (total <= 2500) return Math.round(total * 0.20);
  if (total <= 5000) return Math.round(500 + (total - 2500) * 0.175);
  return Math.round(937.5 + (total - 5000) * 0.15);
}

// Biennial KBO Rule 5 / 2nd Draft (odd/even years) rescues stuck Futures players >= 2 seasons
export function checkBiennialSecondaryDraft(player, year, league = null, rng = Math.random) {
  if (!player || player.stage !== "pro2") return null;
  if (!year || year % 2 !== 0) return null;
  if ((player.pro2Seasons ?? 0) < 2) return null;
  if (rng() > 0.35) return null;

  const kboPool = getTeamPool("pro1", getLocale());
  const candidates = kboPool.filter((c) => c.clubId !== player.clubId);
  if (candidates.length === 0) return null;
  const target = candidates[Math.floor(rng() * candidates.length)];
  const prevClub = getClubById(player.clubId);
  return {
    fromClubId: player.clubId,
    fromTeamName: prevClub ? prevClub.nameKo : player.teamName,
    toClubId: target.clubId,
    toTeamName: target.name,
    compensationManWon: 30000,
    transferRound: 1,
  };
}
