// 에셋 매니페스트 — 논리 키 → 파일 경로/메타.
//
// 파일이 아직 없어도 게임은 정상 동작한다:
//   - 이미지: 로드 실패 시 images.js 가 fallback(기존 SVG 등)으로 대체
//   - BGM:   파일 없으면 무음
//   - 효과음: 파일 불필요 (audio.js 가 Web Audio 로 합성)
//
// 생성된 에셋을 아래 경로/파일명에 맞춰 넣으면 즉시 반영된다.

export const IMAGES = {
  titleHero: {
    src: "assets/img/title-hero.webp",
    landscapeSrc: "assets/img/title-hero-landscape.webp",
    landscapeMedia: "(min-width: 900px), ((orientation: landscape) and (min-width: 480px))",
    width: 540,
    height: 960,
    landscapeWidth: 960,
    landscapeHeight: 540,
    preload: true,
    fetchPriority: "high",
  },
  fieldStadium:  { src: "assets/img/field-stadium.webp",  width: 960, height: 540, preload: true },  // 라이브 픽셀 야구장
  fieldPractice: { src: "assets/img/field-practice.webp", width: 960, height: 540, preload: true },  // 라이브 픽셀 연습장
  eventChampion: { src: "assets/img/event-champion.webp", width: 960, height: 540 },               // 우승 트로피 세리머니
  eventHof:      { src: "assets/img/event-hof.webp",      width: 960, height: 540 },               // 명예의 전당 헌액
  eventDraft:    { src: "assets/img/event-draft.webp",    width: 960, height: 540 },               // 드래프트 입단
  eventIntl:     { src: "assets/img/event-intl.webp",     width: 960, height: 540 },               // 국제대회 금메달(대표팀)
  eventAllstar:  { src: "assets/img/event-allstar.webp",  width: 960, height: 540 },               // 올스타전
  eventMilitary: { src: "assets/img/event-military.webp", width: 960, height: 540 },               // 군 입대
  eventTraining: { src: "assets/img/event-training.webp", width: 960, height: 540 },               // 특훈/재활
  eventAward:    { src: "assets/img/event-award.webp",    width: 960, height: 540 },               // 시상식
  eventInjury:   { src: "assets/img/event-injury.webp",   width: 960, height: 540 },               // 부상
  eventRetire:   { src: "assets/img/event-retire.webp",   width: 960, height: 540 },               // 은퇴(일반)
  eventDemote:   { src: "assets/img/event-demote.webp",   width: 960, height: 540 },               // 강등
  eventFa:       { src: "assets/img/event-fa.webp",       width: 960, height: 540 },               // FA 계약
  eventTrade:    { src: "assets/img/event-trade.webp",    width: 960, height: 540 },               // 트레이드

  // 캐릭터 생성 미리보기 — 얼굴 6종(avatars FACES) × 포즈 2(타자/투수). 우투/우타 기준, 좌측은 CSS scaleX(-1).
  charBatF1: { src: "assets/img/char-bat-f1.webp" },   charPitchF1: { src: "assets/img/char-pitch-f1.webp" },
  charBatF2: { src: "assets/img/char-bat-f2.webp" },   charPitchF2: { src: "assets/img/char-pitch-f2.webp" },
  charBatF3: { src: "assets/img/char-bat-f3.webp" },   charPitchF3: { src: "assets/img/char-pitch-f3.webp" },
  charBatF4: { src: "assets/img/char-bat-f4.webp" },   charPitchF4: { src: "assets/img/char-pitch-f4.webp" },
  charBatF5: { src: "assets/img/char-bat-f5.webp" },   charPitchF5: { src: "assets/img/char-pitch-f5.webp" },
  charBatF6: { src: "assets/img/char-bat-f6.webp" },   charPitchF6: { src: "assets/img/char-pitch-f6.webp" },

  // 결승 POV — 배경(앞=상대) + 전경 소품(투명 누끼, 내 방망이/던지는팔). 모션은 CSS 리깅.
  povBgBat:  { src: "assets/img/pov-bg-bat.webp",  width: 960, height: 540 },    povBgPitch:  { src: "assets/img/pov-bg-pitch.webp", width: 960, height: 540 },
  povFgBat:  { src: "assets/img/pov-fg-bat.webp" },    povFgPitch:  { src: "assets/img/pov-fg-pitch.webp" },
};

export const BGM = {
  menu: { src: "assets/audio/bgm-menu.wav", loop: true },   // 타이틀/메뉴 (차분)
  game: { src: "assets/audio/bgm-game.wav", loop: true },   // 경기(weekly) (경쾌)
};

export function getClubEmblemAsset(clubId = "kbo_gwangju") {
  const safeId = String(clubId || "kbo_gwangju").replace(/[^a-zA-Z0-9_-]/g, "");
  return `assets/img/emblems/${safeId}.webp`;
}

export function getStadiumAsset(stadiumType = "open_modern") {
  const safeType = String(stadiumType || "open_modern").replace(/[^a-zA-Z0-9_-]/g, "");
  return `assets/img/stadiums/stadium_${safeType}.webp`;
}

export function getArchetypeSpriteAsset(archetype = "slugger", pose = "fullbody_front") {
  const arch = String(archetype || "slugger").replace(/[^a-zA-Z0-9_-]/g, "");
  const p = String(pose || "fullbody_front").replace(/[^a-zA-Z0-9_-]/g, "");
  return `assets/img/sprites/${arch}_${p}.webp`;
}

export function getIconAsset(iconKey = "trait_default") {
  const safeKey = String(iconKey || "trait_default").replace(/[^a-zA-Z0-9_-]/g, "");
  return `assets/img/icons/${safeKey}.webp`;
}

export const GENERATED_EMBLEM_IDS = new Set([
  "kbo_busan", "kbo_changwon", "kbo_daegu", "kbo_daejeon", "kbo_gocheok",
  "kbo_gwangju", "kbo_incheon", "kbo_seoul_jamsil_navy", "kbo_seoul_jamsil_red", "kbo_suwon",
  "korea_nt", "sangmu_phoenix",
  "mlb_atlanta", "mlb_boston", "mlb_houston", "mlb_la", "mlb_ny_bronx",
  "mlb_sandiego", "mlb_sanfrancisco", "mlb_texas",
]);

export const GENERATED_ARCHETYPES = new Set([
  "slugger", "technician", "speedster", "fireballer", "finesse_pit", "two_way",
]);

export function hasClubEmblemAsset(clubId) {
  return GENERATED_EMBLEM_IDS.has(String(clubId || ""));
}

export function getStageStadiumAsset(stage = "high", stadiumType = "open_modern", isFinal = false) {
  if (stage === "sangmu") return "assets/img/stadiums/sangmu_military_field.webp";
  if (stage === "high" || stage === "univ") {
    return isFinal ? "assets/img/stadiums/hs_final_sunset.webp" : "assets/img/stadiums/hs_dirt_day.webp";
  }
  if (stage === "pro2") return "assets/img/stadiums/kbo_futures_provincial.webp";
  if (stage === "mlb") return "assets/img/stadiums/mlb_mega_stadium.webp";
  if (stage && String(stage).startsWith("mlb_")) return "assets/img/stadiums/milb_wooden_park.webp";
  if (stadiumType === "dome") return "assets/img/stadiums/kbo_indoor_dome.webp";
  return "assets/img/stadiums/kbo_night_packed.webp";
}

export function getSpriteAndMaskAssets(archetype = "two_way", poseKey = "card") {
  const arch = GENERATED_ARCHETYPES.has(archetype) ? archetype : "two_way";
  const pose = poseKey === "action" ? "action" : "card";
  return {
    spriteSrc: `assets/img/sprites/${arch}_${pose}.webp?v=2`,
    maskSrc: `assets/img/sprites/${arch}_${pose}_jersey_mask.webp?v=2`,
  };
}

const _browserImgCache = new Map();

export function loadCachedBrowserImage(src, onLoad = null) {
  if (!src || typeof Image === "undefined") return null;
  let im = _browserImgCache.get(src);
  if (!im) {
    im = new Image();
    im.decoding = "async";
    im.src = src;
    _browserImgCache.set(src, im);
  }
  if (onLoad) {
    if (im.complete && im.naturalWidth > 0) {
      onLoad(im);
    } else {
      im.addEventListener("load", () => onLoad(im), { once: true });
    }
  }
  return im;
}
