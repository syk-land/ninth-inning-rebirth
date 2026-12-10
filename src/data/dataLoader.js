// Browser-native master database loader and lossless v1 -> v2 save migrator.
// Zero Node-only imports so the game runs without a bundler in browsers and H5 portals.

import { normalizeEquippedGear } from "./gearSlots.js";

export const REGRESSION_KEY_V1 = "ninthinning.regression.v1";
export const REGRESSION_KEY_V2 = "ninthinning.regression.v2";

export const LEGACY_TRAIT_KEYS = new Set([
  "steel_mental",
  "learner",
  "stardom",
  "clutch",
  "big_game",
  "prime_extend",
  "legend_heir",
  "iron_arm",
]);

export const LEGACY_REGION_PREFIX_RULES = [
  { keywords: ["경찰", "상무", "sangmu"], clubId: "sangmu_phoenix" },
  { keywords: ["광주", "호남", "gwangju", "세이버즈"], clubId: "kbo_gwangju" },
  { keywords: ["대구", "경북", "daegu", "모나크스"], clubId: "kbo_daegu" },
  { keywords: ["전주", "그리즐리", "네이비", "jamsil_navy"], clubId: "kbo_seoul_jamsil_navy" },
  { keywords: ["잠실", "제미니", "jamsil_red"], clubId: "kbo_seoul_jamsil_red" },
  { keywords: ["고척", "센티넬", "목동", "gocheok"], clubId: "kbo_gocheok" },
  { keywords: ["부산", "고양", "사직", "타이탄즈", "busan"], clubId: "kbo_busan" },
  { keywords: ["대전", "충청", "피닉스", "daejeon"], clubId: "kbo_daejeon" },
  { keywords: ["인천", "문학", "보야저스", "incheon"], clubId: "kbo_incheon" },
  { keywords: ["수원", "경기", "아케인즈", "suwon"], clubId: "kbo_suwon" },
  { keywords: ["창원", "마산", "티라노스", "changwon"], clubId: "kbo_changwon" },
  { keywords: ["브롱크스", "엠파이어스", "bronx", "empires"], clubId: "mlb_ny_bronx" },
  { keywords: ["로스앤젤레스", "할리우드", "블루웨이브", "bluewaves", "los angeles"], clubId: "mlb_la" },
  { keywords: ["보스턴", "boston"], clubId: "mlb_boston" },
  { keywords: ["샌프란시스코", "san francisco"], clubId: "mlb_sanfrancisco" },
  { keywords: ["샌디에이고", "san diego"], clubId: "mlb_sandiego" },
  { keywords: ["휴스턴", "houston"], clubId: "mlb_houston" },
  { keywords: ["텍사스", "알링턴", "texas"], clubId: "mlb_texas" },
  { keywords: ["애틀랜타", "atlanta"], clubId: "mlb_atlanta" },
];

const ALL_TEN_STATS = [
  "contact", "power", "eye", "speed", "defense",
  "velocity", "control", "breaking", "stamina", "mental",
];

let _cachedDb = null;
let _loadingPromise = null;

export function getMasterDb() {
  return _cachedDb;
}

export function setMasterDb(db) {
  _cachedDb = db;
  return _cachedDb;
}

export function resolveLegacyClubId(rawTeamName, fallbackId = null) {
  if (typeof rawTeamName !== "string" || !rawTeamName.trim()) return fallbackId;
  const trimmed = rawTeamName.trim();
  if (/^(kbo_|npb_|mlb_|hs_|univ_|sangmu_|nt_|korea_nt)/.test(trimmed)) return trimmed;
  if (_cachedDb?.clubs?.byId) {
    for (const club of _cachedDb.clubs.byId.values()) {
      if (club.nameKo === trimmed || club.nameEn === trimmed) return club.id;
    }
  }
  const lower = trimmed.toLowerCase();
  for (const rule of LEGACY_REGION_PREFIX_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw.toLowerCase()))) return rule.clubId;
  }
  return fallbackId;
}

export function localizedField(obj, fieldBase, locale = "en") {
  if (!obj || typeof obj !== "object") return "";
  if (locale === "ko") {
    return obj[`${fieldBase}Ko`] ?? obj[`${fieldBase}En`] ?? obj[fieldBase] ?? "";
  }
  return obj[`${fieldBase}En`] ?? obj[`${fieldBase}Ko`] ?? obj[fieldBase] ?? "";
}

async function defaultFetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while loading ${url}`);
  }
  return res.json();
}

export async function loadMasterGameDatabase({
  jsonDir = "./assets/data",
  artDir = "./assets/art",
  fetchJsonFn = defaultFetchJson,
} = {}) {
  const load = (dir, filename) => fetchJsonFn(`${dir.replace(/\/+$/, "")}/${filename}`);

  const [
    kboClubs,
    amateurClubs,
    mlbClubs,
    npbClubs,
    intlClubs,
    npPart1,
    npPart2,
    npPart3,
    npPart4,
    traits70,
    salaryAndShop,
    events60,
    clutchAndMedia,
    legacyHof,
    uniformAndTiers,
  ] = await Promise.all([
    load(jsonDir, "clubs_kbo_10_and_sangmu.json"),
    load(jsonDir, "clubs_amateur_hs16_univ8.json"),
    load(jsonDir, "clubs_mlb_30_with_minors.json"),
    load(jsonDir, "clubs_npb_12_with_farm.json"),
    load(jsonDir, "clubs_intl_5_national.json"),
    load(jsonDir, "named_players_part1_hs24_kbo21.json"),
    load(jsonDir, "named_players_part2_kbo49.json"),
    load(jsonDir, "named_players_part3_intl16_milb10.json"),
    load(jsonDir, "named_players_part4_mlb30.json"),
    load(jsonDir, "traits_70_catalog.json"),
    load(jsonDir, "salary_and_shop_40_catalog.json"),
    load(jsonDir, "events_60_dilemmas.json"),
    load(jsonDir, "clutch_25_and_media_50.json"),
    load(jsonDir, "legacy_hof_20_events.json"),
    load(artDir, "uniform_palettes_and_card_tiers.json"),
  ]);

  const allClubs = [...kboClubs, ...amateurClubs, ...mlbClubs];
  const clubsById = new Map([...allClubs, ...intlClubs, ...npbClubs].map((c) => [c.id, c]));

  const namedPlayers = [...npPart1, ...npPart2, ...npPart3, ...npPart4];
  const namedById = new Map(namedPlayers.map((p) => [p.id, p]));
  const namedByClubId = new Map();
  for (const p of namedPlayers) {
    if (!namedByClubId.has(p.clubId)) namedByClubId.set(p.clubId, []);
    namedByClubId.get(p.clubId).push(p);
  }

  const traitsById = new Map(traits70.map((t) => [t.id, t]));
  const shopById = new Map(salaryAndShop.shopItems.map((s) => [s.id, s]));

  if (allClubs.length !== 66) throw new Error(`Club count mismatch: ${allClubs.length} !== 66`);
  if (npbClubs.length !== 12) throw new Error(`NPB club count mismatch: ${npbClubs.length} !== 12`);
  if (intlClubs.length !== 5) throw new Error(`Intl club count mismatch: ${intlClubs.length} !== 5`);
  if (namedPlayers.length !== 150) throw new Error(`Named player count mismatch: ${namedPlayers.length} !== 150`);
  if (traits70.length !== 70) throw new Error(`Trait count mismatch: ${traits70.length} !== 70`);
  if (salaryAndShop.shopItems.length !== 40) throw new Error(`Shop count mismatch: ${salaryAndShop.shopItems.length} !== 40`);
  if (events60.length !== 80) throw new Error(`Dilemma event count mismatch: ${events60.length} !== 80`);

  const palettesByClubId = {
    ...(uniformAndTiers.clubPalettes ?? {}),
    ...(uniformAndTiers.intlClubPalettes ?? {}),
    ...(uniformAndTiers.npbClubPalettes ?? {}),
  };

  return {
    clubs: {
      all: allClubs,
      kbo: kboClubs,
      amateur: amateurClubs,
      mlb: mlbClubs,
      npb: npbClubs,
      intl: intlClubs,
      byId: clubsById,
    },
    namedPlayers: { all: namedPlayers, byId: namedById, byClubId: namedByClubId },
    traits: { all: traits70, byId: traitsById },
    economy: { salarySystem: salaryAndShop.salarySystem, shopItems: salaryAndShop.shopItems, shopById },
    events: {
      dilemmas: events60,
      clutchScenarios: clutchAndMedia.clutchScenarios,
      mediaTemplates: clutchAndMedia.mediaAndCommunityTemplates,
    },
    legacy: legacyHof,
    visuals: { ...uniformAndTiers, palettesByClubId },
  };
}

export async function ensureMasterDb(opts = {}) {
  if (_cachedDb) return _cachedDb;
  if (!_loadingPromise) {
    _loadingPromise = loadMasterGameDatabase(opts)
      .then((db) => {
        _cachedDb = db;
        return db;
      })
      .finally(() => {
        _loadingPromise = null;
      });
  }
  return _loadingPromise;
}

export function instantiateNamedPlayersForNewRun(db = _cachedDb, rng = Math.random) {
  if (!db) return [];
  return db.namedPlayers.all.map((tpl) => {
    const rolledStats = {};
    for (const [k, baseVal] of Object.entries(tpl.baseStats)) {
      const delta = (rng() * 2 - 1) * tpl.variancePct;
      rolledStats[k] = Math.round(baseVal * (1 + delta));
    }
    return {
      ...structuredClone(tpl),
      currentStage: tpl.initialStage,
      currentClubId: tpl.clubId,
      stats: rolledStats,
    };
  });
}

export function migrateRegressionSaveV1ToV2(rawV1, db = _cachedDb) {
  const src = rawV1 && typeof rawV1 === "object" ? rawV1 : {};
  const oldPerm = src.permanentPurchases ?? {};
  const oldCaps = oldPerm.statCaps ?? {};

  const isAlreadyV2 = Number(src.schemaVersion ?? 1) >= 2;
  const normalizedCaps = {};
  for (const key of ALL_TEN_STATS) {
    if (oldCaps[key] == null) continue;
    const val = Number(oldCaps[key] ?? 0);
    normalizedCaps[key] = !isAlreadyV2 && val >= 15 && val % 5 === 0
      ? Math.round(val / 5)
      : Math.max(0, Math.round(val));
  }

  const catalogTraitIds = new Set(db ? db.traits.all.map((t) => t.id) : []);
  const filterTraits = (arr) =>
    Array.isArray(arr)
      ? arr.filter((id) => LEGACY_TRAIT_KEYS.has(id) || catalogTraitIds.size === 0 || catalogTraitIds.has(id))
      : [];

  const ownedTraits = filterTraits(oldPerm.ownedTraits);
  const loadoutTraits = filterTraits(src.loadout?.traits).slice(0, 3);
  for (const k of loadoutTraits) {
    if (!ownedTraits.includes(k)) ownedTraits.push(k);
  }

  const ownedRelics = Array.isArray(oldPerm.ownedRelics) ? [...oldPerm.ownedRelics] : [];
  const loadoutRelics = Array.isArray(src.loadout?.relics) ? src.loadout.relics.slice(0, 2) : [];
  for (const k of loadoutRelics) {
    if (!ownedRelics.includes(k)) ownedRelics.push(k);
  }
  const relicLevels = oldPerm.relicLevels && typeof oldPerm.relicLevels === "object"
    ? { ...oldPerm.relicLevels }
    : {};
  for (const k of ownedRelics) {
    if (!(relicLevels[k] >= 1)) relicLevels[k] = 1;
  }

  const hallOfRecords = src.hallOfRecords ? structuredClone(src.hallOfRecords) : {};
  if (Array.isArray(src.pastCareers)) {
    for (const past of src.pastCareers) {
      const mappedClubId = resolveLegacyClubId(past.teamName, past.clubId ?? "kbo_busan");
      if (!hallOfRecords[mappedClubId]) {
        hallOfRecords[mappedClubId] = { retiredNumbers: [], championships: 0 };
      }
      if (past.isRetiredNumber) {
        hallOfRecords[mappedClubId].retiredNumbers.push({
          runNumber: past.runNumber ?? 1,
          playerName: past.playerName ?? "Past Legend",
          jerseyNumber: past.jerseyNumber ?? 7,
          role: past.role ?? "batter",
          careerWar: past.war ?? 45.0,
          signatureTraitId: "clutch_god_gold",
          baseBlueTraitId: "clutch_hitter_blue",
          primaryPitchKey: past.primaryPitchKey ?? "fastball",
          inductedYear: past.year ?? 2038,
        });
      }
    }
  }

  const balance = Math.max(0, Number(src.balance ?? src.points ?? src.rebirthPoints ?? 0));
  const totalEarned = Math.max(balance, Number(src.totalEarned ?? src.totalEarnedPoints ?? balance));
  const runs = Math.max(0, Number(src.runs ?? src.runCount ?? src.rebirthCount ?? 0));
  const unlockedItems = Array.isArray(src.unlockedItems) ? [...src.unlockedItems] : [];
  const trophyGear = Array.isArray(src.trophyGear) ? [...new Set(src.trophyGear.filter(Boolean))] : [];
  const visitedSet = new Set(Array.isArray(src.visitedClubs) ? src.visitedClubs.filter(Boolean) : []);
  for (const cid of Object.keys(hallOfRecords)) {
    if (cid) visitedSet.add(cid);
  }
  const visitedClubs = [...visitedSet];

  let nemesisLedger = {};
  if (Array.isArray(src.nemesisLedger)) {
    for (const entry of src.nemesisLedger) {
      if (entry && entry.rivalId) nemesisLedger[entry.rivalId] = structuredClone(entry);
    }
  } else if (src.nemesisLedger && typeof src.nemesisLedger === "object") {
    nemesisLedger = structuredClone(src.nemesisLedger);
  }

  const rawTalentSlots = Math.max(0, Math.min(2, Number(oldPerm.talentSlots ?? 0)));
  // 재능 슬롯은 회차 업적 전용으로 전환 — 기존 상점 구매분 RP 자동 환불 (1단계 300RP, 2단계 800RP)
  const talentSlotRefund = rawTalentSlots === 2 ? 1100 : rawTalentSlots === 1 ? 300 : 0;

  return {
    schemaVersion: 2,
    migratedFromV1: src.schemaVersion !== 2,
    balance: balance + talentSlotRefund,
    totalEarned: Math.max(totalEarned, balance + talentSlotRefund),
    runs,
    unlockedItems,
    trophyGear,
    equippedGear: normalizeEquippedGear(src.equippedGear, trophyGear),
    visitedClubs,
    favoriteClubId: resolveLegacyClubId(src.favoriteTeamName ?? src.favoriteClubId, src.favoriteClubId ?? "kbo_busan"),
    permanentPurchases: {
      talentSlots: 0,
      statCaps: normalizedCaps,
      ownedTraits,
      ownedRelics,
      relicLevels,
    },
    loadout: {
      startingStat: ["balanced", "battingFocus", "pitchingFocus"].includes(src.loadout?.startingStat)
        ? src.loadout.startingStat
        : null,
      traits: loadoutTraits,
      relics: loadoutRelics,
    },
    nemesisLedger,
    hallOfRecords,
    scoredCareerIds: Array.isArray(src.scoredCareerIds) ? [...src.scoredCareerIds].slice(-50) : [],
    dailyAdDouble: src.dailyAdDouble && typeof src.dailyAdDouble === "object"
      ? { dateKey: String(src.dailyAdDouble.dateKey || ""), count: Math.max(0, Number(src.dailyAdDouble.count || 0)) }
      : { dateKey: "", count: 0 },
    adDoubledCareerIds: Array.isArray(src.adDoubledCareerIds) ? [...src.adDoubledCareerIds].slice(-50) : [],
    legendCards: Array.isArray(src.legendCards) ? structuredClone(src.legendCards).slice(0, 40) : [],
    dreamTeam: src.dreamTeam && typeof src.dreamTeam === "object"
      ? {
          lineup: src.dreamTeam.lineup && typeof src.dreamTeam.lineup === "object" ? { ...src.dreamTeam.lineup } : {},
          clearedStages: Array.isArray(src.dreamTeam.clearedStages) ? [...new Set(src.dreamTeam.clearedStages)] : [],
          matchCount: Math.max(0, Number(src.dreamTeam.matchCount || 0)),
        }
      : { lineup: {}, clearedStages: [], matchCount: 0 },
  };
}

export function migrateActiveCareerPlayerState(playerState) {
  if (!playerState || typeof playerState !== "object") return playerState;
  const p = structuredClone(playerState);
  delete p.activeGearIds; // Legacy career gear now lives in the regression save.
  if (!p.careerId) {
    p.careerId = `car_legacy_${String(p.name || "p").replace(/\s+/g, "_")}_${Number(p.age ?? 16)}_${Number(p.careerStats?.games ?? 0)}`;
  }
  if (!p.clubId) {
    const resolvedClub = resolveLegacyClubId(p.teamName, null);
    if (resolvedClub) p.clubId = resolvedClub;
  }
  if (!p.favoriteClubId) {
    p.favoriteClubId = p.clubId || resolveLegacyClubId(p.teamName, "kbo_busan");
  }
  if (p.militaryBranch === "police" || p.stage === "police") {
    p.militaryBranch = "sangmu";
    if (p.stage === "police") p.stage = "sangmu";
  }
  if (p.militaryRecord?.option === "police") {
    p.militaryRecord.option = "sangmu";
  }
  p.kboQualifiedSeasons = Number(p.kboQualifiedSeasons ?? p.kboSeasons ?? 0);
  p.bankedPartialFaDays = Number(p.bankedPartialFaDays ?? 0);
  p.money = Math.max(0, Number(p.money ?? 0));
  p.clubTrust = Number(p.clubTrust ?? 50);
  p.catalogTraits = Array.isArray(p.catalogTraits) ? [...p.catalogTraits] : [];
  p.ownedShopItems = Array.isArray(p.ownedShopItems) ? [...p.ownedShopItems] : [];
  return p;
}
