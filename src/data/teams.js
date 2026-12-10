// League stages and club pools backed by MasterDB (66 homage clubs + 5 intl rivals) with safe fallbacks.

import { getMasterDb, localizedField } from "./dataLoader.js";
import {
  HIGH_SCHOOL_TEAMS_EN, PRO_TEAMS_EN, UNIV_TEAMS_EN, MLB_TEAMS_EN, NPB_TEAMS_EN,
} from "./teams.en.js";

export const HIGH_SCHOOL_TEAMS = [
  { name: "충청 아카데미고", region: "충남", strength: 60 },
  { name: "서울 중앙체고", region: "서울", strength: 65 },
  { name: "빛고을 제일고", region: "광주", strength: 58 },
  { name: "부산 항구고", region: "부산", strength: 62 },
  { name: "팔공상고", region: "대구", strength: 55 },
  { name: "한강고", region: "서울", strength: 52 },
];

export const PRO_TEAMS = [
  { name: "서울 센티넬즈", region: "서울", strength: 74 },
  { name: "부산 타이탄즈", region: "부산", strength: 67 },
  { name: "대구 모나크스", region: "대구", strength: 73 },
  { name: "광주 세이버즈", region: "광주", strength: 76 },
  { name: "인천 보야저스", region: "인천", strength: 70 },
  { name: "수원 아케인즈", region: "경기", strength: 72 },
  { name: "대전 피닉스", region: "대전", strength: 65 },
  { name: "창원 티라노스", region: "경남", strength: 69 },
  { name: "서울 그리즐리스", region: "서울", strength: 75 },
  { name: "서울 제미니스", region: "서울", strength: 77 },
];

export const UNIV_TEAMS = [
  { name: "대한체육대", region: "서울", strength: 70 },
  { name: "안암 호랑이대", region: "서울", strength: 72 },
  { name: "신촌 독수리대", region: "서울", strength: 69 },
  { name: "남산불교대", region: "서울", strength: 65 },
];

export const MLB_TEAMS = [
  { name: "뉴욕 엠파이어스", region: "뉴욕", strength: 88 },
  { name: "로스앤젤레스 로열즈", region: "로스앤젤레스", strength: 90 },
  { name: "보스턴 크림슨스", region: "보스턴", strength: 82 },
  { name: "휴스턴 코멧츠", region: "휴스턴", strength: 84 },
];

export const NPB_TEAMS = [
  { name: "도쿄 임페리얼즈", region: "도쿄", strength: 83 },
  { name: "효고 스트라이프스", region: "효고", strength: 81 },
  { name: "요코하마 베이웨이브스", region: "요코하마", strength: 78 },
  { name: "히로시마 크림슨즈", region: "히로시마", strength: 77 },
  { name: "신주쿠 스위프츠", region: "도쿄", strength: 75 },
  { name: "나고야 와이번스", region: "나고야", strength: 74 },
  { name: "후쿠오카 팔콘즈", region: "후쿠오카", strength: 84 },
  { name: "오사카 바이슨즈", region: "오사카", strength: 80 },
  { name: "홋카이도 노스스타즈", region: "홋카이도", strength: 79 },
  { name: "지바 시걸스", region: "지바", strength: 76 },
  { name: "센다이 골든윙스", region: "센다이", strength: 75 },
  { name: "사이타마 크레스트즈", region: "사이타마", strength: 74 },
];

const STAGE_META = {
  high:    { weeksPerSeason: 26, gamesPerWeek: 2 },
  univ:    { weeksPerSeason: 22, gamesPerWeek: 2 },
  pro2:    { weeksPerSeason: 20, gamesPerWeek: 5 },
  sangmu:  { weeksPerSeason: 20, gamesPerWeek: 5 },
  pro1:    { weeksPerSeason: 24, gamesPerWeek: 6 },
  npb2:    { weeksPerSeason: 21, gamesPerWeek: 5 },
  npb:     { weeksPerSeason: 25, gamesPerWeek: 6 },
  mlb:     { weeksPerSeason: 27, gamesPerWeek: 6 },
  mlb_aaa: { weeksPerSeason: 25, gamesPerWeek: 6 },
  mlb_aa:  { weeksPerSeason: 23, gamesPerWeek: 6 },
  mlb_a:   { weeksPerSeason: 22, gamesPerWeek: 6 },
};

function mapClubToTeamEntry(club, stage, locale = "en") {
  let displayName = localizedField(club, "name", locale);
  if (stage === "mlb_aaa" || stage === "mlb_aa" || stage === "mlb_a") {
    const levelKey = stage.replace("mlb_", "");
    const aff = club.minorAffiliates?.[levelKey];
    if (aff && locale === "ko") {
      displayName = aff;
    } else if (aff) {
      displayName = `${localizedField(club, "shortName", locale)} (${levelKey.toUpperCase()})`;
    }
  } else if (stage === "npb2") {
    const aff = club.minorAffiliates?.npb2;
    if (aff && locale === "ko") {
      displayName = aff;
    } else if (aff) {
      displayName = `${localizedField(club, "shortName", locale)} (NPB-2)`;
    }
  }
  return {
    clubId: club.id,
    parentClubId: club.id,
    name: displayName,
    nameKo: club.nameKo,
    nameEn: club.nameEn,
    shortName: localizedField(club, "shortName", locale),
    region: localizedField(club, "city", locale),
    strength: club.baseStrength ?? 70,
    colors: club.colors,
    stadium: club.stadium,
    droughtYears: club.droughtYears ?? 0,
    marketTier: club.marketTier ?? "mid",
    clubTrait: club.clubTrait ?? null,
    minorAffiliates: club.minorAffiliates ?? null,
  };
}

export function getClubById(clubId) {
  const db = getMasterDb();
  return db?.clubs?.byId?.get(clubId) ?? null;
}

export function opponentUniformColors(teamOrClub) {
  const normalizeHex = (color) => {
    if (typeof color !== "string" || !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) return null;
    const hex = color.toUpperCase();
    return hex.length === 4 ? hex.replace(/[0-9A-F]/g, (digit) => digit.repeat(2)) : hex;
  };
  const primary = normalizeHex(teamOrClub?.colors?.primary);
  const secondary = normalizeHex(teamOrClub?.colors?.secondary);
  return primary && secondary ? { primary, secondary } : null;
}

export function findClubByTeamName(teamName) {
  const db = getMasterDb();
  if (!db || !teamName) return null;
  for (const club of db.clubs.byId.values()) {
    if (
      club.nameKo === teamName || club.nameEn === teamName || club.id === teamName
      || club.shortNameKo === teamName || club.shortNameEn === teamName
    ) {
      return club;
    }
    if (club.minorAffiliates) {
      if (Object.values(club.minorAffiliates).includes(teamName)) return club;
      for (const lvl of ["aaa", "aa", "a"]) {
        if (`${club.shortNameEn} (${lvl.toUpperCase()})` === teamName || `${club.shortNameKo} (${lvl.toUpperCase()})` === teamName) {
          return club;
        }
      }
      if (`${club.shortNameEn} (NPB-2)` === teamName || `${club.shortNameKo} (NPB-2)` === teamName) {
        return club;
      }
    }
  }
  return null;
}

const LEGACY_PAIR_POOLS = [
  [HIGH_SCHOOL_TEAMS, HIGH_SCHOOL_TEAMS_EN],
  [UNIV_TEAMS, UNIV_TEAMS_EN],
  [PRO_TEAMS, PRO_TEAMS_EN],
  [NPB_TEAMS, NPB_TEAMS_EN],
  [MLB_TEAMS, MLB_TEAMS_EN],
];

export function resolveLocalizedTeamName(teamOrName, stage = null, locale = "en") {
  if (!teamOrName) return "";
  const isObj = typeof teamOrName === "object";
  const rawName = isObj ? (teamOrName.name || teamOrName.teamName || "") : String(teamOrName);
  const clubId = isObj ? (teamOrName.parentClubId ?? teamOrName.clubId ?? null) : null;
  const club = (clubId && getClubById(clubId)) || findClubByTeamName(rawName);
  if (club) {
    return mapClubToTeamEntry(club, stage || "pro1", locale).name;
  }
  for (const [koArr, enArr] of LEGACY_PAIR_POOLS) {
    const koIdx = koArr.findIndex((t) => t.name === rawName);
    if (koIdx >= 0) {
      const targetArr = locale === "ko" ? koArr : enArr;
      return (targetArr[koIdx] ?? enArr[koIdx % enArr.length])?.name ?? rawName;
    }
    const enIdx = enArr.findIndex((t) => t.name === rawName);
    if (enIdx >= 0) {
      const targetArr = locale === "ko" ? koArr : enArr;
      return (targetArr[enIdx] ?? koArr[enIdx % koArr.length])?.name ?? rawName;
    }
  }
  return rawName;
}

export function syncStateLocaleNames(appState, locale = "en") {
  if (!appState) return;
  const p = appState.player;
  const stage = p?.stage ?? appState.league?.stage ?? "high";
  if (p) {
    p.teamName = resolveLocalizedTeamName({ clubId: p.clubId, name: p.teamName }, stage, locale);
    for (const h of p.careerHistory ?? []) {
      if (h.stage === "military") continue;
      h.teamName = resolveLocalizedTeamName({ clubId: h.clubId, name: h.teamName }, h.stage || stage, locale);
      for (const s of h.standings ?? []) {
        s.name = resolveLocalizedTeamName(s.name, h.stage || stage, locale);
      }
    }
  }
  if (appState.league?.teams) {
    const lgStage = appState.league.stage || stage;
    for (const tm of appState.league.teams) {
      const club = (tm.clubId && getClubById(tm.clubId)) || findClubByTeamName(tm.name);
      if (club) {
        const mapped = mapClubToTeamEntry(club, lgStage, locale);
        tm.name = mapped.name;
        tm.region = mapped.region;
      } else {
        tm.name = resolveLocalizedTeamName(tm.name, lgStage, locale);
      }
    }
  }
  for (const wr of appState.season?.weekResults ?? []) {
    if (wr?.home?.team) wr.home.team.name = resolveLocalizedTeamName(wr.home.team, stage, locale);
    if (wr?.away?.team) wr.away.team.name = resolveLocalizedTeamName(wr.away.team, stage, locale);
  }
}

export function getKboFanClubs(locale = "en") {
  return getTeamPool("pro1", locale);
}

export function getTeamPool(stage, locale = "ko") {
  const db = getMasterDb();
  const isMlbBranch = stage === "mlb" || stage === "mlb_aaa" || stage === "mlb_aa" || stage === "mlb_a";
  const isNpbBranch = stage === "npb" || stage === "npb2";

  if (db) {
    if (stage === "high") {
      return db.clubs.amateur
        .filter((c) => c.division === "AMATEUR_HS" || c.id.startsWith("hs_"))
        .map((c) => mapClubToTeamEntry(c, stage, locale));
    }
    if (stage === "univ") {
      return db.clubs.amateur
        .filter((c) => c.division === "AMATEUR_UNIV" || c.id.startsWith("univ_"))
        .map((c) => mapClubToTeamEntry(c, stage, locale));
    }
    if (stage === "pro1" || stage === "pro2") {
      return db.clubs.kbo
        .filter((c) => c.league === "kbo" && c.division === "KBO")
        .map((c) => mapClubToTeamEntry(c, stage, locale));
    }
    if (stage === "sangmu") {
      const sangmu = db.clubs.byId.get("sangmu_phoenix");
      const kboTop9 = db.clubs.kbo
        .filter((c) => c.league === "kbo" && c.division === "KBO")
        .slice(0, 9);
      return [sangmu, ...kboTop9].filter(Boolean).map((c) => mapClubToTeamEntry(c, stage, locale));
    }
    if (isNpbBranch) {
      return (db.clubs.npb ?? []).map((c) => mapClubToTeamEntry(c, stage, locale));
    }
    if (isMlbBranch) {
      return db.clubs.mlb.map((c) => mapClubToTeamEntry(c, stage, locale));
    }
    if (stage === "intl") {
      const korea = db.clubs.byId.get("korea_nt");
      return [korea, ...(db.clubs.intl ?? [])]
        .filter(Boolean)
        .map((c) => mapClubToTeamEntry(c, stage, locale));
    }
  }

  if (locale === "en") {
    if (stage === "high") return HIGH_SCHOOL_TEAMS_EN;
    if (stage === "univ") return UNIV_TEAMS_EN;
    if (stage === "pro1" || stage === "pro2" || stage === "sangmu") return PRO_TEAMS_EN;
    if (isNpbBranch) return NPB_TEAMS_EN;
    if (isMlbBranch) return MLB_TEAMS_EN;
    return [];
  }
  if (stage === "high") return HIGH_SCHOOL_TEAMS;
  if (stage === "univ") return UNIV_TEAMS;
  if (stage === "pro1" || stage === "pro2" || stage === "sangmu") return PRO_TEAMS;
  if (isNpbBranch) return NPB_TEAMS;
  if (isMlbBranch) return MLB_TEAMS;
  return [];
}

export function getStageInfo(stage, locale = "ko") {
  const meta = STAGE_META[stage];
  if (!meta) return null;
  return {
    stage,
    weeksPerSeason: meta.weeksPerSeason,
    gamesPerWeek: meta.gamesPerWeek,
    teams: getTeamPool(stage, locale),
  };
}
