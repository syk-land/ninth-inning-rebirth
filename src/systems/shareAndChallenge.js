// Weekly Underdog Challenge Engine, Proof Code Generator & 1200x630 Career Share Card Renderer
// Pure browser ES module (zero Node dependencies).

export const WEEKLY_UNDERDOG_THEMES = [
  { id: "wk_busan_107", clubId: "kbo_busan", role: "batter", startStatus: "developmental", jersey: 107, titleKo: "등번호 107번 육성선수로 부산 타이탄즈 34년 무관 끝내기", titleEn: "Break Busan Titans' 34-Year Drought as #107 Developmental Batter", bonusMult: 1.25 },
  { id: "wk_daejeon_fire", clubId: "kbo_daejeon", role: "pitcher", startStatus: "drafted", jersey: 99, titleKo: "고졸 파이어볼러로 대전 피닉스 신구장 첫 한국시리즈 제패", titleEn: "Lead Daejeon Phoenix to First Korean Series Title as HS Fireballer", bonusMult: 1.25 },
  { id: "wk_gocheok_mlb", clubId: "kbo_gocheok", role: "batter", startStatus: "drafted", jersey: 7, titleKo: "서울 센티넬즈 유격수에서 MLB 월드시리즈 MVP까지 도장깨기", titleEn: "Seoul Sentinels SS to MLB World Series MVP", bonusMult: 1.20 },
  { id: "wk_changwon_ace", clubId: "kbo_changwon", role: "pitcher", startStatus: "drafted", jersey: 11, titleKo: "조기 상무 입대 후 창원 티라노스 토종 다승왕 등극", titleEn: "Early Sangmu Enlistment into Changwon Tyrannos Ace Wins Crown", bonusMult: 1.15 },
  { id: "wk_twoway_miracle", clubId: "kbo_suwon", role: "two_way", startStatus: "drafted", jersey: 17, titleKo: "이도류 도전: 단일 시즌 10승-20홈런 및 아시안게임 금메달", titleEn: "Two-Way Miracle: 10 Wins, 20 HR & Asian Games Gold", bonusMult: 1.35 },
];

function fnv1aHashHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).toUpperCase().padStart(8, "0");
}

export function getIsoYearWeekKey(dateObj = new Date()) {
  const d = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function createSeededRng(seedVal) {
  let t = typeof seedVal === "number" ? (seedVal >>> 0) : parseInt(fnv1aHashHex(String(seedVal ?? "NIR")), 16) >>> 0;
  if (t === 0) t = 0x6D2B79F5;
  return function rng() {
    t += 0x6D2B79F5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function getWeeklyChallengeConfig(isoWeekKey = getIsoYearWeekKey()) {
  const seed = parseInt(fnv1aHashHex(`NIR_WEEKLY_${isoWeekKey}`), 16);
  const theme = WEEKLY_UNDERDOG_THEMES[seed % WEEKLY_UNDERDOG_THEMES.length];
  return {
    isoWeekKey,
    seed,
    targetClubId: theme.clubId,
    ...theme,
  };
}

export function issueChallengeProofCode({
  isoWeekKey = getIsoYearWeekKey(),
  playerName = "Legend",
  clubId = "kbo_busan",
  totalWar = 0,
  kboRings = 0,
  wsRings = 0,
  isRetiredNumber = false,
} = {}) {
  const warNum = Number(totalWar) || 0;
  const kboNum = Number(kboRings) || 0;
  const wsNum = Number(wsRings) || 0;
  const score = Math.round(warNum * 100 + kboNum * 800 + wsNum * 2000 + (isRetiredNumber ? 1500 : 0));
  const payload = `${isoWeekKey}|${playerName}|${clubId}|${warNum.toFixed(1)}|${kboNum}|${wsNum}|${isRetiredNumber ? 1 : 0}|${score}`;
  const sig = fnv1aHashHex(`NIR_SALT_v2::${payload}`).slice(0, 6);
  return {
    score,
    proofCode: `NIR-${isoWeekKey}-${score}-${sig}`,
    payload,
  };
}

export function generateChallengeProofCode(summary = {}) {
  return issueChallengeProofCode({
    isoWeekKey: summary.weekKey || summary.isoWeekKey || getIsoYearWeekKey(),
    playerName: summary.playerName || "Legend",
    clubId: summary.clubId || "kbo_busan",
    totalWar: summary.careerWar ?? summary.totalWar ?? 0,
    kboRings: summary.kboRings ?? summary.championships ?? 0,
    wsRings: summary.wsRings ?? 0,
    isRetiredNumber: Boolean(summary.isRetiredNumber),
  }).proofCode;
}

export function verifyChallengeProofCode(proofCode, payload) {
  const parts = String(proofCode).split("-");
  if (parts.length < 5 || parts[0] !== "NIR") return false;
  const sig = parts[parts.length - 1];
  const expected = fnv1aHashHex(`NIR_SALT_v2::${payload}`).slice(0, 6);
  return sig === expected;
}

export function renderRetirementShareCard(canvas, summary = {}, clubPalette = {}, locale = "en") {
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext("2d");
  const isKo = locale === "ko";

  const primary = clubPalette?.primary ?? clubPalette?.homeUniform?.capColor ?? "#0F172A";
  const accent = clubPalette?.accent ?? clubPalette?.homeUniform?.accentColor ?? "#FACC15";

  const bgGrad = ctx.createLinearGradient(0, 0, 1200, 630);
  bgGrad.addColorStop(0, "#070B14");
  bgGrad.addColorStop(0.6, "#0F172A");
  bgGrad.addColorStop(1, primary);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1200, 630);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, 1164, 594);

  ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
  ctx.fillRect(48, 48, 340, 534);
  ctx.strokeStyle = "#FDE047";
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 48, 340, 534);

  const tierLabel = String(summary.cardTier || summary.tier || "legend").toUpperCase();
  const runNum = summary.runNumber ?? 1;
  ctx.fillStyle = "#FDE047";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText(`${tierLabel} · RUN #${runNum}`, 72, 88);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 76px sans-serif";
  ctx.fillText(`#${summary.jerseyNumber ?? 7}`, 72, 178);

  ctx.font = "bold 34px sans-serif";
  ctx.fillText(summary.playerName || "Legend", 72, 232);

  const clubDisplay = isKo
    ? (summary.clubNameKo || summary.clubName || "KBO")
    : (summary.clubNameEn || summary.clubName || "KBO");
  ctx.fillStyle = "#94A3B8";
  ctx.font = "20px sans-serif";
  ctx.fillText(`${clubDisplay} · ${summary.pos || "TWO-WAY"}`, 72, 268);

  if (summary.avatarBitmap && typeof ctx.drawImage === "function") {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(summary.avatarBitmap, 110, 286, 216, 216);
  }

  if (summary.isRetiredNumber) {
    ctx.fillStyle = "#FACC15";
    ctx.fillRect(72, 518, 292, 42);
    ctx.fillStyle = "#09090B";
    ctx.font = "bold 18px sans-serif";
    ctx.fillText(isKo ? "구단 영구결번 공식 헌액" : "CLUB RETIRED NUMBER PLATED", 88, 546);
  }

  ctx.fillStyle = "#38BDF8";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText("NINTH INNING REBIRTH — OFFICIAL CAREER ARCHIVE", 428, 80);

  const warVal = Number(summary.totalWar ?? summary.careerWar ?? 0).toFixed(1);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 40px sans-serif";
  ctx.fillText(
    isKo ? `통산 WAR ${warVal}  |  OVR ${summary.peakOvr ?? 150}` : `Career WAR ${warVal}  |  Peak OVR ${summary.peakOvr ?? 150}`,
    428,
    138
  );

  const kboLine = summary.kboStatLine || `${summary.hits ?? 0} H · ${summary.hr ?? 0} HR · ${summary.wins ?? 0} W · ${summary.strikeouts ?? 0} K`;
  const statRows = isKo
    ? [
        `KBO 통산 성적 : ${kboLine}`,
        `MLB 통산 성적 : ${summary.mlbStatLine || "KBO 원클럽 레전드"}`,
        `우승 및 수상  : KS ${summary.kboRings ?? 0}회 · WS ${summary.wsRings ?? 0}회 · MVP ${summary.mvpCount ?? 0}회`,
        `병역 이행     : ${summary.militarySummaryKo || "이행 완료"}`,
        `전생 숙적 설욕: ${(summary.avengedNemeses || []).join(", ") || "기록 없음"}`,
      ]
    : [
        `KBO Totals    : ${kboLine}`,
        `MLB Totals    : ${summary.mlbStatLine || "One-Club KBO Franchise Icon"}`,
        `Hardware      : KS ${summary.kboRings ?? 0} · WS ${summary.wsRings ?? 0} · MVP ${summary.mvpCount ?? 0}`,
        `Service Years : ${summary.careerYears ?? 10} Seasons`,
        `Rivals Avenged: ${(summary.avengedNemeses || []).join(", ") || "None"}`,
      ];

  ctx.font = "23px sans-serif";
  statRows.forEach((line, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? "#F1F5F9" : "#CBD5E1";
    ctx.fillText(line, 428, 210 + idx * 54);
  });

  ctx.fillStyle = "rgba(30, 41, 59, 0.92)";
  ctx.fillRect(428, 516, 720, 66);
  ctx.fillStyle = "#FDE047";
  ctx.font = "bold 22px monospace";
  const code = summary.proofCode || generateChallengeProofCode(summary);
  ctx.fillText(
    isKo ? `회귀 포인트 +${summary.earnedRebirthPts ?? 0} Pt | ${code}` : `Rebirth +${summary.earnedRebirthPts ?? 0} Pt | ${code}`,
    448,
    557
  );

  return canvas;
}

export async function exportOrShareCareerCard(canvas, filename = "ninth_inning_rebirth_legend.png") {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (globalThis.navigator?.canShare) {
    const file = new File([blob], filename, { type: "image/png" });
    if (globalThis.navigator.canShare({ files: [file] })) {
      await globalThis.navigator.share({ title: "Ninth Inning Rebirth Legend Card", files: [file] });
      return { action: "web_share" };
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return { action: "download" };
}
