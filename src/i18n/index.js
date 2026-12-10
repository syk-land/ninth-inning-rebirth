// i18n — locale management, t(key, params), formatGameDate
//
// 사용법:
//   import { t, setLocale, getLocale, formatGameDate } from "./i18n/index.js";
//   t("stat.contact")              -> "컨택" | "Contact"
//   t("log.seasonStart", { team: "북일고", grade: 2 })
//
// state.locale 은 main 진입 시 loadLocaleFromStorage 로 복원되며,
// setLocale 호출 시 localStorage에 별도 키(LOCALE_KEY)로 영속화한다.
// 게임 세이브와는 독립적으로 저장 — 어떤 세이브를 불러와도 사용자 언어 선택은 유지.

import { state } from "../state.js";
import { ko } from "./ko.js";
import { en } from "./en.js";

export const SUPPORTED_LOCALES = ["ko", "en"];
export const DEFAULT_LOCALE = "en";   // 기본 영어 (글로벌 릴리스)

const TABLES = { ko, en };
const LOCALE_KEY = "ninthinning.locale.v1";

const MONTH_ABBR = {
  ko: ["1월","2월","3월","4월","5월","6월","7월","8월","9월","10월","11월","12월"],
  en: ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],
};

const WEEKDAY_KEYS = ["mon","tue","wed","thu","fri","sat","sun"];

export function getLocale() {
  return state.locale ?? DEFAULT_LOCALE;
}

export function setLocale(loc) {
  if (!SUPPORTED_LOCALES.includes(loc)) return false;
  state.locale = loc;
  try { localStorage.setItem(LOCALE_KEY, loc); } catch (_) {}
  // index.html title sync
  if (typeof document !== "undefined") {
    document.title = t("app.title");
    document.documentElement.setAttribute("lang", loc);
  }
  return true;
}

export function toggleLocale() {
  setLocale(getLocale() === "ko" ? "en" : "ko");
}

function isPortalEmbedBrowser() {
  if (typeof window === "undefined") return false;
  try {
    if (window.self !== window.top) return true;
  } catch (_) {
    return true;
  }
  const host = (window.location && window.location.hostname) || "";
  return /gamemonetize|yandex|crazygames|poki/i.test(host);
}

export function loadLocaleFromStorage() {
  try {
    const v = localStorage.getItem(LOCALE_KEY);
    if (SUPPORTED_LOCALES.includes(v)) {
      state.locale = v;
    } else if (
      typeof window !== "undefined"
      && !isPortalEmbedBrowser()
      && String(navigator?.language || "").toLowerCase().startsWith("ko")
    ) {
      state.locale = "ko";
    } else {
      state.locale = DEFAULT_LOCALE;
    }
  } catch (_) {
    state.locale = DEFAULT_LOCALE;
  }
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("lang", state.locale);
  }
}

function lookup(table, key) {
  const parts = key.split(".");
  let cur = table;
  for (const p of parts) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
}

// 한국어 조사 — 받침 유무로 선택. 반환: [받침 있을 때, 없을 때] 쌍 정규화.
const JOSA_PAIRS = {
  "은": ["은", "는"], "는": ["은", "는"], "은/는": ["은", "는"],
  "이": ["이", "가"], "가": ["이", "가"], "이/가": ["이", "가"],
  "을": ["을", "를"], "를": ["을", "를"], "을/를": ["을", "를"],
  "와": ["과", "와"], "과": ["과", "와"], "와/과": ["과", "와"], "과/와": ["과", "와"],
  "으로": ["으로", "로"], "로": ["으로", "로"], "(으)로": ["으로", "로"], "으로/로": ["으로", "로"],
};
const DIGIT_BATCHIM = new Set("013678");   // 영 일 삼 육 칠 팔
const LATIN_BATCHIM = new Set("lmnrLMNR");

// 마지막 글자 받침 판정: 0 = 없음, 1 = 있음, 2 = ㄹ 받침 ((으)로 처리용)
function batchimType(word) {
  const str = String(word ?? "").replace(/[\s)\]}"'’”.,!?]+$/u, "");
  const ch = str.slice(-1);
  if (!ch) return 0;
  const code = ch.charCodeAt(0);
  if (code >= 0xAC00 && code <= 0xD7A3) {
    const jong = (code - 0xAC00) % 28;
    return jong === 0 ? 0 : (jong === 8 ? 2 : 1);
  }
  if (DIGIT_BATCHIM.has(ch)) return (ch === "1" || ch === "8") ? 2 : 1;
  if (LATIN_BATCHIM.has(ch)) return ch === "l" || ch === "L" || ch === "r" || ch === "R" ? 2 : 1;
  return 0;
}

// 조사만 반환 (예: josaPart("구동훈", "은/는") → "은")
export function josaPart(word, pair) {
  const p = JOSA_PAIRS[pair] ?? JOSA_PAIRS[String(pair).replace(/\s/g, "")];
  if (!p) return String(pair);
  const b = batchimType(word);
  if (p[0] === "으로") return b === 1 ? "으로" : "로";   // ㄹ 받침은 "로"
  return b === 0 ? p[1] : p[0];
}

// 단어 + 조사 (예: josa("구동훈", "은/는") → "구동훈은")
export function josa(word, pair) {
  return `${word ?? ""}${josaPart(word, pair)}`;
}

function interpolate(str, params, loc = "ko") {
  if (!params || typeof str !== "string") return str;
  return str.replace(/\{(\w+)(?:\|([^}]+))?\}/g, (m, k, particle) => {
    if (params[k] == null) return `{${k}}`;
    const val = String(params[k]);
    if (!particle) return val;
    return loc === "ko" ? josa(val, particle) : val;   // {name|은} → "구동훈은"
  });
}

export function t(key, params) {
  const loc = getLocale();
  let v = lookup(TABLES[loc], key);
  if (v === undefined) v = lookup(TABLES[DEFAULT_LOCALE], key);
  if (v === undefined) return key;
  if (typeof v === "string") return interpolate(v, params, loc);
  return v;
}

// 게임 날짜 포맷팅 — locale별 패턴
export function formatGameDate(d) {
  if (!d) return "";
  const loc = getLocale();
  const weekday = t("weekday." + WEEKDAY_KEYS[d.dayOfWeek]);
  const monthIdx = Math.max(0, Math.min(11, (d.month ?? 1) - 1));
  return t("dateFormat", {
    month: d.month,
    dayOfMonth: d.dayOfMonth,
    monthAbbr: MONTH_ABBR[loc][monthIdx],
    weekday,
  });
}

// 토글 버튼에 보여줄 라벨 (현재 locale에서 "다른 언어" 라벨)
export function localeToggleLabel() {
  return t("nav.localeToggle");
}
