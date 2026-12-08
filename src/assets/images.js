// 이미지 로더 — 바이너리 이미지 + 폴백 + 비동기 디코딩/지연 로딩.
//
// createImage(key, { fallback }) 는 <img> 를 감싼 컨테이너를 반환하고,
// 파일 로드 실패(미존재 포함) 시 fallback() 의 노드로 즉시 대체한다.
// → 에셋이 아직 없어도 기존 SVG 등으로 게임이 그대로 보인다.

import { IMAGES } from "./manifest.js";

const preloadedCache = new Map();

export function createImage(key, opts = {}) {
  const {
    alt = "",
    fallback = null,
    className = "",
    style = "",
    imgStyle = "",
    onload = null,
    eager = false,
    fetchPriority = "",
  } = opts;
  const wrap = document.createElement("div");
  if (className) wrap.className = className;
  if (style) wrap.style.cssText = style;

  const def = IMAGES[key];
  if (!def) {
    if (fallback) wrap.appendChild(fallback());
    else wrap.style.display = "none";
    return wrap;
  }

  const img = document.createElement("img");
  img.alt = alt;
  img.decoding = "async";
  img.loading = (eager || def.preload) ? "eager" : "lazy";
  const fp = fetchPriority || def.fetchPriority;
  if (fp) img.fetchPriority = fp;
  if (def.width) img.width = def.width;
  if (def.height) img.height = def.height;
  // imgStyle: <img> 전용 추가 스타일 (예: transform:scaleX(-1) 손방향 반전). 폴백 노드엔 미적용.
  img.style.cssText = "display:block; width:100%; height:auto;" + imgStyle;
  img.addEventListener("error", () => {
    wrap.innerHTML = "";
    if (fallback) wrap.appendChild(fallback());
    else wrap.style.display = "none";
  });
  if (onload) img.addEventListener("load", () => onload(img, wrap));
  img.src = def.src;

  if (def.landscapeSrc) {
    const picture = document.createElement("picture");
    picture.style.cssText = "display:block; width:100%; height:100%;";
    const source = document.createElement("source");
    source.media = def.landscapeMedia || "(orientation: landscape)";
    source.srcset = def.landscapeSrc;
    source.type = "image/webp";
    if (def.landscapeWidth) source.width = def.landscapeWidth;
    if (def.landscapeHeight) source.height = def.landscapeHeight;
    picture.appendChild(source);
    picture.appendChild(img);
    wrap.appendChild(picture);
  } else {
    wrap.appendChild(img);
  }
  return wrap;
}

// preload=true 인 핵심 이미지만 백그라운드로 미리 받아 캐시 (이벤트 일러스트는 lazy 유지).
export function preloadImages() {
  for (const k of Object.keys(IMAGES)) {
    const def = IMAGES[k];
    if (!def.preload) continue;
    let targetSrc = def.src;
    if (def.landscapeSrc) {
      const useLandscape = typeof window !== "undefined"
        && window.matchMedia?.(def.landscapeMedia || "(orientation: landscape)")?.matches;
      targetSrc = useLandscape ? def.landscapeSrc : def.src;
    }
    if (preloadedCache.has(targetSrc)) continue;
    const im = new Image();
    im.decoding = "async";
    im.src = targetSrc;
    preloadedCache.set(targetSrc, im);
  }
  // 소형 NPC 초상화(48×48) 프리로드로 딜레마/멘토 최초 오픈 시 0.1s 빈 박스 깜빡임 방지
  const npcPreloads = [
    "assets/img/portraits/npc_coach.webp",
    "assets/img/portraits/npc_trainer.webp",
    "assets/img/portraits/npc_reporter.webp",
    "assets/img/portraits/npc_scout.webp",
    "assets/img/portraits/npc_mentor.webp",
  ];
  for (const src of npcPreloads) {
    if (preloadedCache.has(src)) continue;
    const im = new Image();
    im.decoding = "async";
    im.src = src;
    preloadedCache.set(src, im);
  }
}
