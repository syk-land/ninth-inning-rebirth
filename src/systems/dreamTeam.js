// Retired Legend Dream Team (9 Batters + 6 Pitchers) & 18-Stage CPU Quest Engine
// Pure browser ES module (zero Node dependencies).

import { state } from "../state.js";
import { getClubById } from "../data/teams.js";
import { getMasterDb, localizedField } from "../data/dataLoader.js";
import { BATTER_STATS, PITCHER_STATS, statScale, overallScore } from "./player.js";
import { addBalance, saveRegressionMeta } from "./regression.js";
import { pickClutchScenario, resolveClutchDecision } from "./clutchAtBat.js";
import { getLocale } from "../i18n/index.js";

export const BATTER_SLOTS = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"];
export const PITCHER_SLOTS = ["SP1", "SP2", "SP3", "RP1", "RP2", "CP"];
export const ALL_DREAM_SLOTS = [...BATTER_SLOTS, ...PITCHER_SLOTS];

export const MAX_LEGEND_CARDS = 40;
const REPLACEMENT_OVR = 42;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const POS_SLOT_LABELS = {
  C: { ko: "포수", en: "C" },
  "1B": { ko: "1루수", en: "1B" },
  "2B": { ko: "2루수", en: "2B" },
  "3B": { ko: "3루수", en: "3B" },
  SS: { ko: "유격수", en: "SS" },
  LF: { ko: "좌익수", en: "LF" },
  CF: { ko: "중견수", en: "CF" },
  RF: { ko: "우익수", en: "RF" },
  DH: { ko: "지명타자", en: "DH" },
  SP1: { ko: "1선발", en: "SP1" },
  SP2: { ko: "2선발", en: "SP2" },
  SP3: { ko: "3선발", en: "SP3" },
  RP1: { ko: "필승조1", en: "RP1" },
  RP2: { ko: "필승조2", en: "RP2" },
  CP: { ko: "마무리", en: "CP" },
};

export function getDreamSlotLabel(slotKey, locale = getLocale()) {
  const rec = POS_SLOT_LABELS[slotKey];
  if (!rec) return slotKey;
  return locale === "ko" ? rec.ko : rec.en;
}

export const DREAM_CPU_STAGES = [
  { id: "bronze_1", tier: "bronze", idx: 1, targetOvr: 48, rewardRp: 40, nameKo: "브론즈 I · 주말리그 연합", nameEn: "Bronze I · Weekend League XI" },
  { id: "bronze_2", tier: "bronze", idx: 2, targetOvr: 53, rewardRp: 50, nameKo: "브론즈 II · 고교 올스타", nameEn: "Bronze II · Prep All-Stars" },
  { id: "bronze_3", tier: "bronze", idx: 3, targetOvr: 58, rewardRp: 65, nameKo: "브론즈 III · 대학 최강선발", nameEn: "Bronze III · Varsity Elite" },
  { id: "silver_1", tier: "silver", idx: 1, targetOvr: 65, rewardRp: 80, nameKo: "실버 I · 퓨처스 북부", nameEn: "Silver I · Futures North" },
  { id: "silver_2", tier: "silver", idx: 2, targetOvr: 70, rewardRp: 95, nameKo: "실버 II · 상무 피닉스 정예", nameEn: "Silver II · Sangmu Core" },
  { id: "silver_3", tier: "silver", idx: 3, targetOvr: 76, rewardRp: 110, nameKo: "실버 III · 퓨처스 올스타", nameEn: "Silver III · Futures All-Stars" },
  { id: "gold_1", tier: "gold", idx: 1, targetOvr: 83, rewardRp: 130, nameKo: "골드 I · KBO 다크호스", nameEn: "Gold I · KBO Darkhorse" },
  { id: "gold_2", tier: "gold", idx: 2, targetOvr: 89, rewardRp: 150, nameKo: "골드 II · 가을야구 강호", nameEn: "Gold II · KBO Contenders" },
  { id: "gold_3", tier: "gold", idx: 3, targetOvr: 95, rewardRp: 175, nameKo: "골드 III · 한국시리즈 챔프", nameEn: "Gold III · Korean Series Champs" },
  { id: "platinum_1", tier: "platinum", idx: 1, targetOvr: 102, rewardRp: 200, nameKo: "플래티넘 I · 마이너 AA 선봉", nameEn: "Platinum I · Double-A Stars" },
  { id: "platinum_2", tier: "platinum", idx: 2, targetOvr: 108, rewardRp: 230, nameKo: "플래티넘 II · 트리플A 최강", nameEn: "Platinum II · Triple-A Kings" },
  { id: "platinum_3", tier: "platinum", idx: 3, targetOvr: 115, rewardRp: 260, nameKo: "플래티넘 III · 아시안 드림팀", nameEn: "Platinum III · Asian Dreamers" },
  { id: "diamond_1", tier: "diamond", idx: 1, targetOvr: 122, rewardRp: 300, nameKo: "다이아 I · 빅리그 와일드카드", nameEn: "Diamond I · MLB Wildcard" },
  { id: "diamond_2", tier: "diamond", idx: 2, targetOvr: 129, rewardRp: 340, nameKo: "다이아 II · 내셔널리그 올스타", nameEn: "Diamond II · NL All-Stars" },
  { id: "diamond_3", tier: "diamond", idx: 3, targetOvr: 136, rewardRp: 390, nameKo: "다이아 III · 월드시리즈 왕조", nameEn: "Diamond III · WS Dynasty" },
  { id: "world_1", tier: "world", idx: 1, targetOvr: 142, rewardRp: 450, nameKo: "월드 I · WBC 파이널리스트", nameEn: "World I · WBC Finalists" },
  { id: "world_2", tier: "world", idx: 2, targetOvr: 149, rewardRp: 520, nameKo: "월드 II · 글로벌 레전드 XI", nameEn: "World II · Global Legends" },
  { id: "world_3", tier: "world", idx: 3, targetOvr: 156, rewardRp: 650, nameKo: "월드 III · 야구 신화 올스타", nameEn: "World III · Immortal Hall IX" },
];

export const DREAM_TIERS = [
  { key: "bronze", ko: "브론즈", en: "Bronze" },
  { key: "silver", ko: "실버", en: "Silver" },
  { key: "gold", ko: "골드", en: "Gold" },
  { key: "platinum", ko: "플래티넘", en: "Platinum" },
  { key: "diamond", ko: "다이아", en: "Diamond" },
  { key: "world", ko: "월드", en: "World" },
];

function ensureDreamMeta(meta = state.regression) {
  if (!meta || typeof meta !== "object") return null;
  if (!Array.isArray(meta.legendCards)) meta.legendCards = [];
  if (!meta.dreamTeam || typeof meta.dreamTeam !== "object") {
    meta.dreamTeam = { lineup: {}, clearedStages: [], matchCount: 0 };
  }
  if (!meta.dreamTeam.lineup || typeof meta.dreamTeam.lineup !== "object") meta.dreamTeam.lineup = {};
  if (!Array.isArray(meta.dreamTeam.clearedStages)) meta.dreamTeam.clearedStages = [];
  meta.dreamTeam.matchCount = Math.max(0, Number(meta.dreamTeam.matchCount || 0));
  return meta;
}

function avgObjValues(obj, keys) {
  if (!obj || !keys?.length) return 42;
  let sum = 0;
  for (const k of keys) sum += Number(obj[k] ?? 42);
  return sum / keys.length;
}

function normalizeStatToDream(rawVal, stage, hofTotal = 0) {
  const sc = Math.max(1, statScale(stage));
  const bonus = Math.min(18, Math.max(0, Number(hofTotal || 0)) * 0.03);
  return Math.round(clamp((Number(rawVal ?? 48) / sc) * 1.15 + bonus, 35, 165));
}

function resolvePrimaryBatterPos(player) {
  const pos = String(player?.position || "").toUpperCase();
  if (BATTER_SLOTS.includes(pos)) return pos;
  if (pos === "SP" || pos === "RP" || pos === "CP" || pos === "P") return "DH";
  const spd = Number(player?.batter?.speed ?? 50);
  const def = Number(player?.batter?.defense ?? 50);
  const pwr = Number(player?.batter?.power ?? 50);
  if (def >= 65 && spd >= 65) return "CF";
  if (def >= 62) return "SS";
  if (pwr >= 65) return "1B";
  return "LF";
}

function resolvePitcherRole(player) {
  const pos = String(player?.position || "").toUpperCase();
  if (pos === "CP") return "CP";
  if (pos === "RP") return "RP";
  if (pos === "SP") return "SP";
  const sta = Number(player?.pitcher?.stamina ?? 50);
  if (sta < 48) return "RP";
  return "SP";
}

export function archiveRetiredLegendCard(player, hofTotal = 0, meta = state.regression) {
  const m = ensureDreamMeta(meta);
  if (!m || !player) return null;

  const cardId = String(player.careerId || `card_${Date.now().toString(36)}`);
  const existing = m.legendCards.find((c) => c.cardId === cardId);
  if (existing) return existing;

  const stage = player.stage && player.stage !== "retire"
    ? player.stage
    : (player.careerHistory?.slice(-1)[0]?.stage || "high");
  const batter = {};
  for (const k of BATTER_STATS) {
    batter[k] = normalizeStatToDream(player.batter?.[k] ?? 48, stage, hofTotal);
  }
  const pitcher = {};
  for (const k of PITCHER_STATS) {
    pitcher[k] = normalizeStatToDream(player.pitcher?.[k] ?? 48, stage, hofTotal);
  }

  const batOvr = Math.round(avgObjValues(batter, BATTER_STATS));
  const pitOvr = Math.round(avgObjValues(pitcher, PITCHER_STATS));
  const isTwoWay = player.archetype === "two_way" || (batOvr >= 72 && pitOvr >= 72);
  const isPurePitcher = !isTwoWay && (
    player.role === "pitcher"
    || ["fireballer", "finesse_pit"].includes(player.archetype)
    || pitOvr > batOvr + 6
  );

  const clubId = player.clubId || player.favoriteClubId || "kbo_busan";
  const club = getClubById(clubId);
  const card = {
    cardId,
    name: player.name || "Legend",
    jerseyNumber: Number(player.jerseyNumber ?? 7),
    clubId,
    clubNameKo: club?.nameKo || player.teamName || "KBO",
    clubNameEn: club?.nameEn || player.teamName || "KBO",
    archetype: player.archetype || (isTwoWay ? "two_way" : isPurePitcher ? "fireballer" : "slugger"),
    role: isTwoWay ? "two_way" : isPurePitcher ? "pitcher" : "batter",
    bats: player.bats || "R",
    throws: player.throws || "R",
    primaryPos: resolvePrimaryBatterPos(player),
    pitcherRole: resolvePitcherRole(player),
    isTwoWay,
    isRetiredNumber: Boolean(player.isRetiredNumberInducted),
    batter,
    pitcher,
    pitches: player.pitches?.available ? { ...player.pitches } : { available: ["fastball", "slider"], primary: "fastball" },
    catalogTraits: [...new Set([...(player.catalogTraits ?? []), ...(player.traits ?? [])])].slice(0, 8),
    ovr: isTwoWay ? Math.round((batOvr + pitOvr) / 2) : isPurePitcher ? pitOvr : batOvr,
    batOvr,
    pitOvr,
    peakRawOvr: Math.round(overallScore(player)),
    hofScore: Math.round(Number(hofTotal || 0)),
    createdAt: Date.now(),
  };

  m.legendCards.unshift(card);
  trimLegendVault(m);
  saveRegressionMeta();
  return card;
}

function trimLegendVault(meta) {
  if (!Array.isArray(meta.legendCards) || meta.legendCards.length <= MAX_LEGEND_CARDS) return;
  const slottedIds = new Set(Object.values(meta.dreamTeam?.lineup ?? {}).filter(Boolean));
  const pinned = meta.legendCards.filter((c) => slottedIds.has(c.cardId));
  const rest = meta.legendCards
    .filter((c) => !slottedIds.has(c.cardId))
    .sort((a, b) => (b.ovr - a.ovr) || (b.createdAt - a.createdAt));
  meta.legendCards = [...pinned, ...rest].slice(0, MAX_LEGEND_CARDS);
}

// 기존 영구결번 명패만 있고 legendCards 가 비어있을 때 기존 회차 명패를 카드로 자동 복원
export function backfillLegendCardsFromPlaques(meta = state.regression) {
  const m = ensureDreamMeta(meta);
  if (!m) return 0;
  let added = 0;
  for (const [clubId, rec] of Object.entries(m.hallOfRecords ?? {})) {
    const club = getClubById(clubId);
    for (const pl of rec?.retiredNumbers ?? []) {
      const cardId = `plaque_${clubId}_${pl.jerseyNumber}_${pl.playerName}`;
      const baseStat = Math.round(clamp(96 + Math.min(48, Number(pl.careerWar || 40) * 0.45), 88, 152));
      const isTwoWay = pl.archetype === "two_way";
      const isPitcher = !isTwoWay && (pl.role === "pitcher" || ["fireballer", "finesse_pit"].includes(pl.archetype));
      const batter = {};
      const pitcher = {};
      for (const k of BATTER_STATS) batter[k] = isPitcher ? Math.round(baseStat * 0.55) : baseStat;
      for (const k of PITCHER_STATS) pitcher[k] = (isPitcher || isTwoWay) ? baseStat : Math.round(baseStat * 0.55);
      const batOvr = Math.round(avgObjValues(batter, BATTER_STATS));
      const pitOvr = Math.round(avgObjValues(pitcher, PITCHER_STATS));
      const existing = m.legendCards.find((c) => c.cardId === cardId);
      if (existing) {
        const needsHeal = existing.pitOvr !== pitOvr || existing.batOvr !== batOvr;
        if (needsHeal) {
          existing.batter = batter;
          existing.pitcher = pitcher;
          existing.batOvr = batOvr;
          existing.pitOvr = pitOvr;
          existing.ovr = isTwoWay ? Math.round((batOvr + pitOvr) / 2) : isPitcher ? pitOvr : batOvr;
          added++;
        }
        continue;
      }
      m.legendCards.push({
        cardId,
        name: pl.playerName || "Legend",
        jerseyNumber: Number(pl.jerseyNumber ?? 7),
        clubId,
        clubNameKo: club?.nameKo || clubId,
        clubNameEn: club?.nameEn || clubId,
        archetype: pl.archetype || (isTwoWay ? "two_way" : isPitcher ? "fireballer" : "slugger"),
        role: isTwoWay ? "two_way" : isPitcher ? "pitcher" : "batter",
        bats: "R",
        throws: "R",
        primaryPos: "DH",
        pitcherRole: "SP",
        isTwoWay,
        isRetiredNumber: true,
        batter,
        pitcher,
        pitches: { available: ["fastball", pl.primaryPitchKey || "slider", "curve"], primary: pl.primaryPitchKey || "fastball" },
        catalogTraits: [pl.signatureTraitId, pl.baseBlueTraitId].filter(Boolean),
        ovr: isTwoWay ? Math.round((batOvr + pitOvr) / 2) : isPitcher ? pitOvr : batOvr,
        batOvr,
        pitOvr,
        hofScore: Math.round(Number(pl.careerWar || 40) * 5),
        createdAt: Date.now(),
      });
      added++;
    }
  }
  if (added > 0) {
    trimLegendVault(m);
    saveRegressionMeta();
  }
  return added;
}

export function isCardEligibleForSlot(card, slotKey) {
  if (!card) return false;
  const isPitcherSlot = PITCHER_SLOTS.includes(slotKey);
  if (isPitcherSlot) {
    return card.isTwoWay || card.role === "pitcher" || (card.pitOvr ?? 0) >= (card.batOvr ?? 0);
  }
  if (slotKey === "DH") {
    return card.isTwoWay || card.role !== "pitcher" || (card.batOvr ?? 0) >= 60;
  }
  return card.isTwoWay || card.role !== "pitcher";
}

export function assignCardToSlot(meta, slotKey, cardId) {
  const m = ensureDreamMeta(meta);
  if (!m || !ALL_DREAM_SLOTS.includes(slotKey)) return { ok: false, reason: "invalid_slot" };
  if (!cardId) {
    delete m.dreamTeam.lineup[slotKey];
    saveRegressionMeta();
    return { ok: true };
  }
  const card = m.legendCards.find((c) => c.cardId === cardId);
  if (!card) return { ok: false, reason: "card_not_found" };
  if (!isCardEligibleForSlot(card, slotKey)) return { ok: false, reason: "role_mismatch" };

  const targetIsPitcher = PITCHER_SLOTS.includes(slotKey);
  for (const [k, existingId] of Object.entries(m.dreamTeam.lineup)) {
    if (existingId !== cardId || k === slotKey) continue;
    const existingIsPitcher = PITCHER_SLOTS.includes(k);
    // 이도류 카드는 타자 1자리 + 투수 1자리 동시 배치(🔗) 허용, 같은 계열 중복 배치는 이동
    if (!card.isTwoWay || existingIsPitcher === targetIsPitcher) {
      delete m.dreamTeam.lineup[k];
    }
  }
  m.dreamTeam.lineup[slotKey] = cardId;
  saveRegressionMeta();
  return { ok: true };
}

export function clearDreamSlot(meta, slotKey) {
  const m = ensureDreamMeta(meta);
  if (!m) return;
  delete m.dreamTeam.lineup[slotKey];
  saveRegressionMeta();
}

export function autoAssignDreamLineup(meta = state.regression) {
  const m = ensureDreamMeta(meta);
  if (!m) return {};
  const cards = [...m.legendCards];
  const lineup = {};
  const usedBat = new Set();
  const usedPit = new Set();

  // 1) 투수 6자리 채우기 (이도류·투수 카드 우선)
  const pitCandidates = cards
    .filter((c) => c.isTwoWay || c.role === "pitcher")
    .sort((a, b) => (b.pitOvr ?? b.ovr) - (a.pitOvr ?? a.ovr));
  for (const slot of PITCHER_SLOTS) {
    const preferredRole = slot.startsWith("SP") ? "SP" : slot === "CP" ? "CP" : "RP";
    let pick = pitCandidates.find((c) => !usedPit.has(c.cardId) && c.pitcherRole === preferredRole);
    if (!pick) pick = pitCandidates.find((c) => !usedPit.has(c.cardId));
    if (pick) {
      lineup[slot] = pick.cardId;
      usedPit.add(pick.cardId);
    }
  }

  // 2) 타자 9자리 채우기 (이도류는 투타 동시 배치 허용)
  const batCandidates = cards
    .filter((c) => c.isTwoWay || c.role !== "pitcher")
    .sort((a, b) => (b.batOvr ?? b.ovr) - (a.batOvr ?? a.ovr));
  // 2a) 원포지션 일치 우선
  for (const slot of BATTER_SLOTS) {
    if (slot === "DH") continue;
    const pick = batCandidates.find((c) => !usedBat.has(c.cardId) && c.primaryPos === slot);
    if (pick) {
      lineup[slot] = pick.cardId;
      usedBat.add(pick.cardId);
    }
  }
  // 2b) 남은 타자 슬롯 + DH 채우기
  for (const slot of BATTER_SLOTS) {
    if (lineup[slot]) continue;
    const pick = batCandidates.find((c) => !usedBat.has(c.cardId));
    if (pick) {
      lineup[slot] = pick.cardId;
      usedBat.add(pick.cardId);
    }
  }

  m.dreamTeam.lineup = lineup;
  saveRegressionMeta();
  return lineup;
}

function makeReplacementPlayer(slotKey) {
  const isPit = PITCHER_SLOTS.includes(slotKey);
  const batter = {};
  const pitcher = {};
  for (const k of BATTER_STATS) batter[k] = REPLACEMENT_OVR;
  for (const k of PITCHER_STATS) pitcher[k] = REPLACEMENT_OVR;
  return {
    cardId: `repl_${slotKey}`,
    name: `Rookie (${slotKey})`,
    isReplacement: true,
    clubId: null,
    bats: "R",
    throws: "R",
    primaryPos: isPit ? "DH" : slotKey,
    pitcherRole: isPit ? slotKey.replace(/\d+$/, "") : "SP",
    batter,
    pitcher,
    pitches: { available: ["fastball", "slider"], primary: "fastball" },
    catalogTraits: [],
    ovr: REPLACEMENT_OVR,
    batOvr: REPLACEMENT_OVR,
    pitOvr: REPLACEMENT_OVR,
  };
}

export function computeDreamTeamSummary(meta = state.regression) {
  const m = ensureDreamMeta(meta);
  const cardsById = new Map((m?.legendCards ?? []).map((c) => [c.cardId, c]));
  const lineup = m?.dreamTeam?.lineup ?? {};

  const clubCounts = {};
  const uniqueCards = new Set();
  const cardSlotCount = {};
  let sumOvr = 0;
  let filledCount = 0;

  for (const slot of ALL_DREAM_SLOTS) {
    const cid = lineup[slot];
    const card = cid ? cardsById.get(cid) : null;
    if (card) {
      filledCount++;
      cardSlotCount[cid] = (cardSlotCount[cid] || 0) + 1;
      const slotOvr = PITCHER_SLOTS.includes(slot) ? (card.pitOvr ?? card.ovr) : (card.batOvr ?? card.ovr);
      sumOvr += slotOvr;
      if (!uniqueCards.has(cid)) {
        uniqueCards.add(cid);
        if (card.clubId) clubCounts[card.clubId] = (clubCounts[card.clubId] || 0) + 1;
      }
    } else {
      sumOvr += REPLACEMENT_OVR;
    }
  }

  let dominantClubId = null;
  let dominantCount = 0;
  for (const [cid, cnt] of Object.entries(clubCounts)) {
    if (cnt > dominantCount) {
      dominantClubId = cid;
      dominantCount = cnt;
    }
  }

  let synergyTier = "none";
  let synergyBonusPct = 0;
  if (dominantCount >= 8) { synergyTier = "gold"; synergyBonusPct = 10; }
  else if (dominantCount >= 5) { synergyTier = "silver"; synergyBonusPct = 6; }
  else if (dominantCount >= 3) { synergyTier = "bronze"; synergyBonusPct = 3; }

  const baseAvg = sumOvr / ALL_DREAM_SLOTS.length;
  const teamOvr = +(baseAvg * (1 + synergyBonusPct / 100)).toFixed(1);

  return {
    teamOvr,
    baseAvg: +baseAvg.toFixed(1),
    filledCount,
    totalSlots: ALL_DREAM_SLOTS.length,
    dominantClubId,
    dominantCount,
    synergyTier,
    synergyBonusPct,
    cardSlotCount,
  };
}

export function isDreamStageUnlocked(stageId, meta = state.regression) {
  const m = ensureDreamMeta(meta);
  const idx = DREAM_CPU_STAGES.findIndex((s) => s.id === stageId);
  if (idx <= 0) return idx === 0;
  const prevId = DREAM_CPU_STAGES[idx - 1].id;
  return Boolean(m?.dreamTeam?.clearedStages?.includes(prevId));
}

function buildMyDreamRoster(meta, synergyMult) {
  const m = ensureDreamMeta(meta);
  const cardsById = new Map((m?.legendCards ?? []).map((c) => [c.cardId, c]));
  const lineup = m?.dreamTeam?.lineup ?? {};

  const scaleCard = (rawCard) => {
    const c = structuredClone(rawCard);
    for (const k of BATTER_STATS) c.batter[k] = Math.round((c.batter[k] ?? REPLACEMENT_OVR) * synergyMult);
    for (const k of PITCHER_STATS) c.pitcher[k] = Math.round((c.pitcher[k] ?? REPLACEMENT_OVR) * synergyMult);
    return c;
  };

  const batters = BATTER_SLOTS.map((slot) => {
    const cid = lineup[slot];
    const card = cid ? cardsById.get(cid) : null;
    return scaleCard(card || makeReplacementPlayer(slot));
  });
  const pitchers = {};
  for (const slot of PITCHER_SLOTS) {
    const cid = lineup[slot];
    const card = cid ? cardsById.get(cid) : null;
    pitchers[slot] = scaleCard(card || makeReplacementPlayer(slot));
  }
  return { batters, pitchers };
}

function buildCpuRoster(stageDef, locale = getLocale()) {
  const ovr = stageDef.targetOvr;
  const batters = BATTER_SLOTS.map((slot, i) => {
    const jitter = ((i % 3) - 1) * 2;
    const batter = {};
    for (const k of BATTER_STATS) batter[k] = Math.max(35, ovr + jitter);
    return {
      cardId: `cpu_${stageDef.id}_b${i}`,
      name: locale === "ko" ? `CPU ${slot}` : `CPU ${slot}`,
      bats: i % 3 === 0 ? "L" : "R",
      batter,
      ovr,
    };
  });
  const makePit = (role, delta) => {
    const pitcher = {};
    for (const k of PITCHER_STATS) pitcher[k] = Math.max(35, ovr + delta);
    return {
      cardId: `cpu_${stageDef.id}_${role}`,
      name: `${stageDef.tier.toUpperCase()} ${role}`,
      throws: role === "RP2" ? "L" : "R",
      pitcher,
      pitches: { available: ["fastball", "slider", "curve", "splitter"], primary: "fastball" },
      ovr: ovr + delta,
    };
  };
  return {
    batters,
    pitchers: {
      SP1: makePit("SP1", 1),
      SP2: makePit("SP2", 0),
      SP3: makePit("SP3", -1),
      RP1: makePit("RP1", 0),
      RP2: makePit("RP2", 1),
      CP: makePit("CP", 3),
    },
  };
}

export function createDreamMatch(stageId, meta = state.regression, locale = getLocale()) {
  const m = ensureDreamMeta(meta);
  const stageDef = DREAM_CPU_STAGES.find((s) => s.id === stageId) ?? DREAM_CPU_STAGES[0];
  const summary = computeDreamTeamSummary(m);
  const synergyMult = 1 + (summary.synergyBonusPct || 0) / 100;
  const myRoster = buildMyDreamRoster(m, synergyMult);
  const cpuRoster = buildCpuRoster(stageDef, locale);

  const matchIdx = Number(m?.dreamTeam?.matchCount ?? 0);
  const spSlot = ["SP1", "SP2", "SP3"][matchIdx % 3];

  return {
    stageId: stageDef.id,
    stageDef,
    myTeamName: locale === "ko" ? "내 드림팀" : "My Dream Team",
    cpuTeamName: locale === "ko" ? stageDef.nameKo : stageDef.nameEn,
    myTeamOvr: summary.teamOvr,
    cpuTeamOvr: stageDef.targetOvr,
    synergyBonusPct: summary.synergyBonusPct,
    spSlot,
    myRoster,
    cpuRoster,
    myBatIdx: 0,
    cpuBatIdx: 0,
    inning: 1,
    isTop: true, // Top = CPU bats (My team pitches), Bottom = My team bats
    inningsMy: [],
    inningsCpu: [],
    myScore: 0,
    cpuScore: 0,
    myHits: 0,
    cpuHits: 0,
    myErrors: 0,
    cpuErrors: 0,
    clutchCount: 0,
    pendingClutch: null,
    finished: false,
    winner: null,
    rewardEarnedRp: 0,
    log: [],
  };
}

function selectActivePitcher(roster, inning, spSlot, leadDiff) {
  if (inning <= 6) return roster.pitchers[spSlot] || roster.pitchers.SP1;
  if (inning === 7) return roster.pitchers.RP1 || roster.pitchers[spSlot];
  if (inning === 8) return roster.pitchers.RP2 || roster.pitchers.RP1;
  if (leadDiff >= 0 && leadDiff <= 3) return roster.pitchers.CP || roster.pitchers.RP2;
  return roster.pitchers.RP2 || roster.pitchers.CP;
}

function rollDreamAtBat(batter, pitcher, rng = Math.random) {
  const b = batter.batter ?? {};
  const p = pitcher.pitcher ?? {};
  const con = Number(b.contact ?? 50);
  const pwr = Number(b.power ?? 50);
  const eye = Number(b.eye ?? 50);
  const spd = Number(b.speed ?? 50);
  const vel = Number(p.velocity ?? 50);
  const ctrl = Number(p.control ?? 50);
  const brk = Number(p.breaking ?? 50);

  const stuff = (vel + brk) / 2;
  const cDiff = clamp(con - stuff, -45, 45);
  const eDiff = clamp(eye - ctrl, -45, 45);
  const pDiff = clamp(pwr - stuff, -45, 45);

  const kPct = clamp(19 - cDiff * 0.20, 6, 36);
  const bbPct = clamp(8.5 + eDiff * 0.16, 3, 20);
  const r = rng() * 100;
  if (r < kPct) return "K";
  if (r < kPct + bbPct) return "BB";

  const hitPct = clamp(29 + cDiff * 0.21, 14, 48);
  if (rng() * 100 >= hitPct) return "OUT";

  const hrPct = clamp(10 + pDiff * 0.25, 2, 34);
  const dblPct = clamp(20 + (pwr - 50) * 0.10, 12, 30);
  const trpPct = clamp(2 + (spd - 50) * 0.05, 1, 7);
  const q = rng() * 100;
  if (q < hrPct) return "HR";
  if (q < hrPct + trpPct) return "3B";
  if (q < hrPct + trpPct + dblPct) return "2B";
  return "1B";
}

function applyOutcomeToBases(bases, outcome) {
  const b = [...bases];
  let runs = 0;
  if (outcome === "BB") {
    if (b[0] && b[1] && b[2]) runs++;
    if (b[0] && b[1]) b[2] = true;
    if (b[0]) b[1] = true;
    b[0] = true;
    return { bases: b, runs };
  }
  const steps = outcome === "HR" ? 4 : outcome === "3B" ? 3 : outcome === "2B" ? 2 : outcome === "1B" ? 1 : 0;
  if (steps === 0) return { bases: b, runs: 0 };
  for (let s = 0; s < steps; s++) {
    if (b[2]) runs++;
    b[2] = b[1];
    b[1] = b[0];
    b[0] = s === 0;
  }
  return { bases: b, runs };
}

function ensureHalfState(match) {
  if (match._half) return match._half;
  const bases = match.inning >= 10 ? [false, true, false] : [false, false, false];
  match._half = {
    outs: 0,
    bases,
    runs: 0,
    hits: 0,
    halfFinished: false,
  };
  return match._half;
}

function finalizeMatchIfComplete(match, meta) {
  if (match.finished) return;
  match.finished = true;
  if (match.myScore === match.cpuScore) {
    // 타이브레이크 최종 결판 (홈 팀 우세 or 스탯 우위 가산)
    const edge = (match.myTeamOvr - match.cpuTeamOvr) * 0.015;
    if (Math.random() < clamp(0.52 + edge, 0.2, 0.85)) {
      match.myScore += 1;
      match.inningsMy[match.inningsMy.length - 1] = (match.inningsMy[match.inningsMy.length - 1] ?? 0) + 1;
    } else {
      match.cpuScore += 1;
      match.inningsCpu[match.inningsCpu.length - 1] = (match.inningsCpu[match.inningsCpu.length - 1] ?? 0) + 1;
    }
  }
  match.winner = match.myScore > match.cpuScore ? "my" : "cpu";
  const m = ensureDreamMeta(meta);
  if (m) {
    m.dreamTeam.matchCount = (m.dreamTeam.matchCount || 0) + 1;
    if (match.winner === "my" && !m.dreamTeam.clearedStages.includes(match.stageId)) {
      m.dreamTeam.clearedStages.push(match.stageId);
      match.rewardEarnedRp = Number(match.stageDef?.rewardRp ?? 0);
      if (match.rewardEarnedRp > 0) addBalance(match.rewardEarnedRp);
    }
    saveRegressionMeta();
  }
}

function finishHalfInning(match, meta) {
  const half = match._half;
  if (match.isTop) {
    match.inningsCpu.push(half.runs);
    match.isTop = false;
    match._half = null;
    // 9회말 이상인데 이미 내가 앞서 있으면 말 공격 생략하고 끝내기 승리 처리
    if (match.inning >= 9 && match.myScore > match.cpuScore) {
      match.inningsMy.push("X");
      finalizeMatchIfComplete(match, meta);
      return;
    }
  } else {
    match.inningsMy.push(half.runs);
    match.isTop = true;
    match._half = null;
    if (match.inning >= 9 && match.myScore !== match.cpuScore) {
      finalizeMatchIfComplete(match, meta);
      return;
    }
    if (match.inning >= 15) {
      finalizeMatchIfComplete(match, meta);
      return;
    }
    match.inning += 1;
  }
}

// 이닝 1회(또는 중단된 반이닝 재개) 진행. 승부처 발생 시 pendingClutch 세팅 후 일시정지.
export function stepDreamInning(match, { meta = state.regression, allowClutch = true, rng = Math.random, locale = getLocale() } = {}) {
  if (!match || match.finished || match.pendingClutch) return match;
  const isKo = locale === "ko";

  // 한 번 호출 시 현재 반이닝 (또는 top -> bot 1이닝 전체)을 진행
  const maxSteps = 2;
  for (let pass = 0; pass < maxSteps; pass++) {
    if (match.finished || match.pendingClutch) break;
    const half = ensureHalfState(match);
    const myBatting = !match.isTop;
    const myLead = match.myScore - match.cpuScore;
    const battingLineup = myBatting ? match.myRoster.batters : match.cpuRoster.batters;
    const pitchingRoster = myBatting ? match.cpuRoster : match.myRoster;
    const pitcher = selectActivePitcher(pitchingRoster, match.inning, match.spSlot, myBatting ? -myLead : myLead);

    let halfPaGuard = 60;
    while (half.outs < 3 && halfPaGuard-- > 0) {
      const idx = myBatting ? match.myBatIdx : match.cpuBatIdx;
      const batter = battingLineup[idx % battingLineup.length];

      // 승부처 체크 (7회 이후, 점수차 2점 이하, 최대 2회)
      if (allowClutch && match.clutchCount < 2 && match.inning >= 7 && Math.abs(match.myScore - match.cpuScore) <= 2 && rng() < 0.38) {
        const activeCard = myBatting ? batter : pitcher;
        const oppPlayer = myBatting ? pitcher : batter;
        const scenario = pickClutchScenario({
          stage: "pro1",
          role: myBatting ? "batter" : "pitcher",
          isPostseason: true,
        }, rng);
        match.clutchCount += 1;
        match.pendingClutch = {
          inning: match.inning,
          isTop: match.isTop,
          role: myBatting ? "batter" : "pitcher",
          activeCard,
          oppPlayer,
          bases: [...half.bases],
          outs: half.outs,
          scoreDiff: match.myScore - match.cpuScore,
          scenario,
        };
        return match;
      }

      if (myBatting) match.myBatIdx++;
      else match.cpuBatIdx++;

      const outcome = rollDreamAtBat(batter, pitcher, rng);
      if (outcome === "K" || outcome === "OUT") {
        half.outs++;
      } else {
        if (outcome !== "BB") {
          half.hits++;
          if (myBatting) match.myHits++;
          else match.cpuHits++;
        }
        const adv = applyOutcomeToBases(half.bases, outcome);
        half.bases = adv.bases;
        if (adv.runs > 0) {
          half.runs += adv.runs;
          if (myBatting) match.myScore += adv.runs;
          else match.cpuScore += adv.runs;
          match.log.unshift(
            isKo
              ? `${match.inning}회${match.isTop ? "초" : "말"} ${batter.name} ${outcome} (${adv.runs}타점)`
              : `${match.inning}${match.isTop ? "T" : "B"} ${batter.name} ${outcome} (${adv.runs} RBI)`
          );
          if (myBatting && match.inning >= 9 && match.myScore > match.cpuScore) {
            // 끝내기!
            finishHalfInning(match, meta);
            return match;
          }
        }
      }
    }

    if (half.runs === 0) {
      match.log.unshift(
        isKo
          ? `${match.inning}회${match.isTop ? "초" : "말"} 무득점 (${half.hits}안타)`
          : `${match.inning}${match.isTop ? "T" : "B"} Scoreless (${half.hits} H)`
      );
    }
    if (match.log.length > 24) match.log.length = 24;
    finishHalfInning(match, meta);
  }
  return match;
}

// 승부처 결과 반영 (직접 플레이 결과 코드 또는 4지선다 전술 선택)
export function resolveDreamClutch(match, {
  mode = "auto",        // "direct" | "tactical" | "auto"
  directOutcome = null, // "HR" | "2B" | "1B" | "BB" | "K" | "OUT"
  optionId = null,
  meta = state.regression,
  rng = Math.random,
  locale = getLocale(),
} = {}) {
  if (!match || !match.pendingClutch) return { ok: false };
  const cl = match.pendingClutch;
  const half = ensureHalfState(match);
  const myBatting = !cl.isTop;
  const isKo = locale === "ko";

  if (myBatting) match.myBatIdx++;
  else match.cpuBatIdx++;

  let outcome = "OUT";
  let note = "";

  if (mode === "direct" && directOutcome) {
    outcome = directOutcome;
    note = isKo ? `직접 플레이: ${outcome}` : `Direct Play: ${outcome}`;
  } else if (mode === "tactical" && cl.scenario) {
    const fakePlayer = cl.role === "batter"
      ? { stage: "pro1", batter: cl.activeCard.batter, catalogTraits: cl.activeCard.catalogTraits ?? [] }
      : { stage: "pro1", pitcher: cl.activeCard.pitcher, catalogTraits: cl.activeCard.catalogTraits ?? [] };
    const res = resolveClutchDecision(cl.scenario, optionId, fakePlayer, null, rng, locale);
    if (cl.role === "batter") {
      outcome = res.success ? (res.outcomeType === "HR" ? "HR" : res.outcomeType === "2B" ? "2B" : res.outcomeType === "BB" ? "BB" : "1B") : "OUT";
    } else {
      outcome = res.success ? "K" : (res.outcomeType === "BS_HR" ? "HR" : res.outcomeType === "BB" ? "BB" : "1B");
    }
    note = res.playByPlay || (isKo ? `전술 선택: ${outcome}` : `Tactical Call: ${outcome}`);
  } else {
    const batter = myBatting ? cl.activeCard : cl.oppPlayer;
    const pitcher = myBatting ? cl.oppPlayer : cl.activeCard;
    outcome = rollDreamAtBat(batter, pitcher, rng);
    note = isKo ? `자동 진행: ${outcome}` : `Auto: ${outcome}`;
  }

  let runsScored = 0;
  if (outcome === "K" || outcome === "OUT") {
    half.outs++;
  } else {
    if (outcome !== "BB") {
      half.hits++;
      if (myBatting) match.myHits++;
      else match.cpuHits++;
    }
    const adv = applyOutcomeToBases(half.bases, outcome);
    half.bases = adv.bases;
    runsScored = adv.runs;
    if (runsScored > 0) {
      half.runs += runsScored;
      if (myBatting) match.myScore += runsScored;
      else match.cpuScore += runsScored;
    }
  }

  match.log.unshift(
    isKo
      ? `⚡ ${cl.inning}회${cl.isTop ? "초" : "말"} [${cl.activeCard.name}] ${note}${runsScored > 0 ? ` (+${runsScored}점)` : ""}`
      : `⚡ ${cl.inning}${cl.isTop ? "T" : "B"} [${cl.activeCard.name}] ${note}${runsScored > 0 ? ` (+${runsScored} R)` : ""}`
  );
  if (match.log.length > 24) match.log.length = 24;

  match.pendingClutch = null;

  if (myBatting && match.inning >= 9 && match.myScore > match.cpuScore) {
    finishHalfInning(match, meta);
  } else if (half.outs >= 3) {
    finishHalfInning(match, meta);
  }

  return { ok: true, outcome, runsScored, note };
}

export function simDreamMatchToEnd(match, meta = state.regression, rng = Math.random, locale = getLocale()) {
  let guard = 60;
  while (match && !match.finished && guard-- > 0) {
    if (match.pendingClutch) {
      resolveDreamClutch(match, { mode: "auto", meta, rng, locale });
    } else {
      stepDreamInning(match, { meta, allowClutch: false, rng, locale });
    }
  }
  return match;
}
