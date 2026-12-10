// 오디오 매니저 — 효과음(Web Audio 16-bit 합성) + BGM(지연 로드 파일).
//
// 설계:
//   - 효과음: 파일 0. Web Audio 로 즉석 16-bit 합성 (타격/홈런/삼진/클릭/스탯업/마일스톤 등).
//   - BGM:   파일 기반(manifest.BGM). preload="none" + 첫 사용자 제스처·비음소거 시점에만
//            실제 src 로드하여 초기 페이지 로딩(1.3MB×2 WAV)을 즉시 완료시킨다.
//   - 모바일/백그라운드 대응: visibilitychange / pagehide 시 BGM & AudioContext 일시정지,
//            복귀 시 자동 재개.
//   - 음소거/볼륨: systems/settings.js (muted / bgmVolume / sfxVolume).

import { getSetting } from "../systems/settings.js";
import { BGM, SFX_FILES } from "./manifest.js";
import { ProceduralBaseballAudio } from "../audio/proceduralAudio.js";
import { state } from "../state.js";

const sfxBufferCache = new Map();
let sfxPreloadStarted = false;

function preloadSfxBuffers(c) {
  if (!c || sfxPreloadStarted || typeof fetch !== "function") return;
  sfxPreloadStarted = true;
  for (const [key, url] of Object.entries(SFX_FILES)) {
    fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => (buf ? c.decodeAudioData(buf) : null))
      .then((decoded) => { if (decoded) sfxBufferCache.set(key, decoded); })
      .catch(() => {});
  }
}

function playDecodedSfx(c, key, vol, gainScale = 1.0) {
  const buf = sfxBufferCache.get(key);
  if (!c || !buf) return false;
  if (c.state === "suspended") c.resume().catch(() => {});
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = Math.min(1, vol * gainScale);
  src.connect(g);
  g.connect(c.destination);
  src.start(0);
  return true;
}

function isAmateurStage() {
  const st = state?.player?.stage;
  return st === "high" || st === "univ";
}

const BREAKING_PITCHES = new Set(["slider", "curve", "changeup", "splitter", "forkball"]);
function isBreakingPitch(pitchType) {
  return BREAKING_PITCHES.has(String(pitchType || "").toLowerCase());
}

const bgmFadeTimers = new WeakMap();
function fadeAudioVolume(el, targetVol, ms = 360, onDone = null) {
  if (!el) { if (onDone) onDone(); return; }
  const prevTimer = bgmFadeTimers.get(el);
  if (prevTimer) { clearInterval(prevTimer); bgmFadeTimers.delete(el); }
  const startVol = Number.isFinite(el.volume) ? el.volume : 0;
  const steps = Math.max(1, Math.round(ms / 25));
  let step = 0;
  const timer = setInterval(() => {
    step++;
    const u = Math.min(1, step / steps);
    // Smooth cosine-eased crossfade curve
    const eased = 0.5 - 0.5 * Math.cos(Math.PI * u);
    try { el.volume = clamp01(startVol + (targetVol - startVol) * eased); } catch (_) {}
    if (u >= 1) {
      clearInterval(timer);
      bgmFadeTimers.delete(el);
      if (onDone) onDone();
    }
  }, 25);
  bgmFadeTimers.set(el, timer);
}

let ctx = null;
let unlocked = false;
let currentBgm = null;        // { key, el } — el 은 실제 재생 준비 시 생성
const bgmCache = {};          // key -> HTMLAudioElement
let unlockWired = false;
let adPaused = false;
let procAudio = null;

export function getProceduralAudio() {
  if (!procAudio) {
    procAudio = new ProceduralBaseballAudio();
  }
  return procAudio;
}

function hasActiveUserGesture() {
  if (unlocked || typeof window === "undefined") return true;
  const ua = globalThis.navigator?.userActivation;
  return Boolean(ua && (ua.hasBeenActive || ua.isActive));
}

function audioCtx() {
  if (!hasActiveUserGesture()) return null;
  if (!ctx) {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (AC) ctx = new AC();
  }
  return ctx;
}
const clamp01 = v => Math.max(0, Math.min(1, v));
const isMuted = () => !!getSetting("muted");
const sfxVol  = () => clamp01(getSetting("sfxVolume") ?? 0.6);
const bgmVol  = () => clamp01(getSetting("bgmVolume") ?? 0.4);

function ensureBgmElement(key) {
  const def = BGM[key];
  if (!def) return null;
  let el = bgmCache[key];
  if (!el) {
    el = new Audio();
    el.preload = "none";
    el.loop = !!def.loop;
    const canOgg = typeof el.canPlayType === "function" && el.canPlayType("audio/ogg; codecs=vorbis") !== "";
    el.src = canOgg || !def.fallbackSrc ? def.src : def.fallbackSrc;
    el.addEventListener("error", () => {
      if (def.fallbackSrc && !el.dataset.fellBack) {
        el.dataset.fellBack = "1";
        el.src = def.fallbackSrc;
      }
    });
    bgmCache[key] = el;
  }
  el.volume = bgmVol();
  return el;
}

const CHIPTUNE_BGM_KEYS = new Set(["menu", "title", "start", "shop", "dreamteam", "game", "weekly", "derby", "homerunderby", "final", "finals", "clutch"]);

function startPendingBgmIfReady() {
  if (!currentBgm || isMuted() || adPaused || !hasActiveUserGesture()) return;
  if (typeof document !== "undefined" && document.hidden) return;
  const vol = bgmVol(), pa = getProceduralAudio();
  pa.setMuted(false);
  pa.setBgmVolume(vol);
  if (vol <= 0.001) {
    pa.stopBgm();
    if (currentBgm.el) { try { currentBgm.el.pause(); } catch (_) {} }
    return;
  }

  // Prefer mastered multi-instrument OGG BGM files first with smooth fade-in
  if (BGM[currentBgm.key] && typeof Audio !== "undefined") {
    pa.stopBgm();
    if (!currentBgm.el) currentBgm.el = ensureBgmElement(currentBgm.key);
    if (currentBgm.el) {
      const el = currentBgm.el;
      if (el.paused) {
        el.volume = 0.01;
        const p = el.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            if (currentBgm?.el === el && !isMuted() && !adPaused) {
              fadeAudioVolume(el, vol, 300);
            }
          }).catch(() => {
            // Fallback to procedural chiptune only if file playback fails
            const c = audioCtx();
            if (c) {
              if (unlocked) pa.markUserGestureUnlocked();
              pa.ctx = c;
              pa.startBgm(currentBgm.key, vol);
            }
          });
        } else {
          fadeAudioVolume(el, vol, 300);
        }
      } else {
        fadeAudioVolume(el, vol, 180);
      }
      return;
    }
  }

  const c = audioCtx();
  if (c) {
    if (unlocked) pa.markUserGestureUnlocked();
    pa.ctx = c;
    if (c.state === "suspended") {
      c.resume().then(() => {
        if (currentBgm && !isMuted() && !adPaused && !(typeof document !== "undefined" && document.hidden)) {
          pa.startBgm(currentBgm.key, bgmVol());
        }
      }).catch(() => {});
    }
    if (pa.startBgm(currentBgm.key, vol)) return;
  }
}

// 첫 사용자 제스처에 오디오 unlock (모바일/브라우저 자동재생 정책 우회 + BGM 지연 로드 트리거).
export function initAudioUnlock() {
  if (unlockWired) return;
  unlockWired = true;

  const handler = () => {
    unlocked = true;
    const pa = getProceduralAudio();
    pa.markUserGestureUnlocked();
    const c = audioCtx();
    if (c) {
      pa.ctx = c;
      if (c.state === "suspended") c.resume().catch(() => {});
      preloadSfxBuffers(c);
    }
    startPendingBgmIfReady();
    window.removeEventListener("pointerdown", handler);
    window.removeEventListener("keydown", handler);
  };
  window.addEventListener("pointerdown", handler, { passive: true });
  window.addEventListener("keydown", handler, { passive: true });

  // 모바일/탭 백그라운드 대응: 화면이 가려지면 BGM·AudioContext 정지, 복귀 시 이어서 재생.
  const onHidden = () => {
    if (procAudio) { procAudio.stopBgm(); procAudio.stopTensionDrums(); }
    tensionOn = false;
    if (currentBgm?.el) { try { currentBgm.el.pause(); } catch (_) {} }
    if (ctx && ctx.state === "running") { ctx.suspend().catch(() => {}); }
  };
  const onVisible = () => {
    if (ctx && ctx.state === "suspended" && unlocked && !isMuted()) {
      ctx.resume().catch(() => {});
    }
    startPendingBgmIfReady();
    syncTensionLayer();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || document.visibilityState === "hidden") onHidden();
    else onVisible();
  });
  window.addEventListener("pagehide", onHidden);
  wireTensionLayerWatcher();
  window.addEventListener("pageshow", onVisible);
  window.addEventListener("gm-sdk-event", (e) => {
    const name = e?.detail?.name;
    if (name === "SDK_GAME_PAUSE") {
      adPaused = true;
      onHidden();
    } else if (name === "SDK_GAME_START") {
      adPaused = false;
      onVisible();
    }
  });
}

// ── 효과음 (Web Audio 16-bit 합성) ────────────────────────────────
function whiteNoise(c, dur) {
  const n = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  return src;
}

const SFX_LAST_PLAYED = new Map();
const SFX_COOLDOWN_MS = {
  statUp: 140,
  milestone: 450,
  good: 180,
  click: 45,
  speed: 60,
  bat_single: 120,
  bat_homerun: 300,
};

export function sfx(name, opts = {}) {
  const pa = getProceduralAudio();
  pa.setMuted(isMuted());
  pa.setVolume(sfxVol());
  if (name === "clutchHeartbeatStop") {
    pa.stopClutchHeartbeat();
    return;
  }
  if (isMuted() || (typeof document !== "undefined" && document.hidden) || adPaused) return;
  const cd = SFX_COOLDOWN_MS[name] ?? 60;
  const nowTs = Date.now();
  if (nowTs - (SFX_LAST_PLAYED.get(name) ?? 0) < cd) return;
  SFX_LAST_PLAYED.set(name, nowTs);
  if (typeof window !== "undefined" && !unlocked) {
    const ua = globalThis.navigator?.userActivation;
    if (!ua || (!ua.hasBeenActive && !ua.isActive)) return;
  }
  const vol = sfxVol();
  if (vol <= 0.001) return;
  const c = audioCtx();
  if (c) {
    pa.ctx = c;
    preloadSfxBuffers(c);
  }

  if (unlocked) pa.markUserGestureUnlocked();
  const mat = isAmateurStage() ? "metal" : "wood";
  const batKey = isAmateurStage() ? "bat_metal" : "bat_crack";
  const breaking = isBreakingPitch(opts.pitchType);
  switch (name) {
    case "bat_single":
      if (playDecodedSfx(c, `bat_${mat}_1b`, vol, 0.95) || playDecodedSfx(c, batKey, vol, 0.92)) return;
      pa.playBatSingle(opts.exitVeloKmh ?? 152);
      return;
    case "bat_double":
      if (playDecodedSfx(c, `bat_${mat}_2b`, vol, 1.0) || playDecodedSfx(c, batKey, vol, 1.0)) return;
      pa.playBatDouble(opts.exitVeloKmh ?? 164);
      return;
    case "bat_triple":
      if (playDecodedSfx(c, `bat_${mat}_3b`, vol, 1.05) || playDecodedSfx(c, batKey, vol, 1.08)) return;
      pa.playBatTriple(opts.exitVeloKmh ?? 172);
      return;
    case "bat_homerun":
    case "homerun":
      if (playDecodedSfx(c, `bat_${mat}_hr`, vol, 1.08)) return;
      if (playDecodedSfx(c, batKey, vol, 1.12)) {
        playDecodedSfx(c, "hr_cheer", vol, 0.85);
        return;
      }
      pa.playBatHomerun(opts.exitVeloKmh ?? 180);
      return;
    case "pitch":
      if (playDecodedSfx(c, breaking ? "pitch_breaking" : "pitch_fastball", vol, 0.88)) return;
      break;
    case "swing_miss":
      if (playDecodedSfx(c, "swing_miss", vol, 0.92)) return;
      pa.playSwingMiss();
      return;
    case "mitt_pop":
    case "mittPop":
      if (playDecodedSfx(c, breaking ? "mitt_breaking" : "mitt_fastball", vol, 0.96) || playDecodedSfx(c, "mitt_pop", vol, 0.95)) return;
      pa.playMittPop(opts.velocityKmh ?? 152);
      return;
    case "foul_tick":
      if (playDecodedSfx(c, "foul_tick", vol, 0.90)) return;
      pa.playFoulTick();
      return;
    case "absBeep":
      pa.playAbsStrikeBeep(Boolean(opts.isBorderlineClip));
      return;
    case "pitchClockTick":
      pa.playPitchClockWarning(opts.secondsLeft ?? 3);
      return;
    case "brokenBat":
      pa.playBrokenBat();
      return;
    case "clutchHeartbeatStart":
      pa.startClutchHeartbeat(opts.bpm ?? 96);
      return;
    case "nemesisSting":
      pa.playNemesisWarningSting();
      return;
    case "cardUpgrade":
      pa.playCardTierUpgrade();
      return;
    case "crowdCheer":
    case "crowd":
      if (playDecodedSfx(c, "hr_cheer", vol, 0.85)) return;
      pa.playCrowdCheer(opts.durationSec ?? 0.8);
      return;
    case "batCrack":
      if (playDecodedSfx(c, `bat_${mat}_2b`, vol, 1.0) || playDecodedSfx(c, batKey, vol, 1.0)) return;
      pa.playBatCrack(opts.exitVeloKmh ?? 165);
      return;
    case "strikeout":
    case "strikeoutSiren":
      if (playDecodedSfx(c, "strikeout_cheer", vol, 0.98)) return;
      pa.playStrikeoutSiren();
      return;
    case "hrFanfare":
      if (playDecodedSfx(c, `bat_${mat}_hr`, vol, 0.95)) return;
      pa.playHomeRunFanfare();
      return;
  }

  if (!c) return;
  if (c.state === "suspended") c.resume().catch(() => {});
  const t = c.currentTime;
  const out = c.createGain();
  out.gain.value = 1;
  out.connect(c.destination);

  const tone = (freq, dur, type = "sine", peak = 0.3, delay = 0, freqEnd = null) => {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t + delay);
    if (freqEnd != null) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + delay + dur);
    }
    const env = c.createGain();
    o.connect(env); env.connect(out);
    env.gain.setValueAtTime(0.0001, t + delay);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * vol), t + delay + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
    o.start(t + delay); o.stop(t + delay + dur + 0.02);
  };
  const crack = (dur, peak = 0.4, hpFreq = 1500) => {
    const src = whiteNoise(c, dur);
    const env = c.createGain();
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = hpFreq;
    src.connect(hp); hp.connect(env); env.connect(out);
    env.gain.setValueAtTime(Math.max(0.0002, peak * vol), t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.start(t); src.stop(t + dur + 0.02);
  };
  const noiseBand = (filterType, freq, dur, peak, env01) => {
    const src = whiteNoise(c, dur);
    const flt = c.createBiquadFilter(); flt.type = filterType;
    if (Array.isArray(freq)) {
      flt.frequency.setValueAtTime(freq[0], t);
      flt.frequency.exponentialRampToValueAtTime(freq[1], t + dur);
    } else { flt.frequency.value = freq; flt.Q.value = 0.7; }
    const env = c.createGain();
    src.connect(flt); flt.connect(env); env.connect(out);
    env.gain.setValueAtTime(0.0001, t);
    for (const [tp, gp] of env01) {
      const time = t + dur * tp, g = Math.max(0.0001, peak * vol * gp);
      if (gp <= 0.0001) env.gain.exponentialRampToValueAtTime(g, time);
      else env.gain.linearRampToValueAtTime(g, time);
    }
    src.start(t); src.stop(t + dur + 0.02);
  };

  switch (name) {
    case "click":
      tone(740, 0.04, "square", 0.11, 0, 520);
      break;
    case "speed":
      tone(587, 0.04, "square", 0.10, 0);
      tone(880, 0.05, "square", 0.10, 0.03);
      break;
    case "pitch":
      noiseBand("lowpass", [3200, 600], 0.18, 0.22, [[0.12, 1], [1, 0.0001]]);
      break;
    case "hit":
      // 16-bit crisp wooden bat crack + pop
      crack(0.09, 0.45, 1700);
      tone(240, 0.09, "triangle", 0.22, 0, 110);
      tone(520, 0.06, "square", 0.10, 0.01, 780);
      break;
    case "out":
      crack(0.06, 0.20, 1200);
      tone(145, 0.13, "triangle", 0.16, 0, 95);
      break;
    case "homerun":
      // Big bat crack + 16-bit rising home run fanfare
      crack(0.12, 0.48, 1600);
      tone(392, 0.12, "square", 0.20, 0.02);
      tone(523, 0.14, "square", 0.22, 0.10);
      tone(659, 0.16, "square", 0.22, 0.19);
      tone(784, 0.34, "sawtooth", 0.24, 0.28);
      break;
    case "crowd":
      noiseBand("bandpass", 1100, 1.5, 0.46, [[0.18, 1], [0.5, 0.7], [1, 0.0001]]);
      break;
    case "strikeout":
      tone(220, 0.14, "square", 0.22, 0, 165);
      tone(146, 0.24, "square", 0.20, 0.09, 105);
      break;
    case "statUp":
      // Kairosoft-style crisp 16-bit stat-up chime
      tone(659, 0.07, "square", 0.13, 0);
      tone(880, 0.08, "square", 0.14, 0.055);
      tone(1175, 0.12, "triangle", 0.18, 0.11);
      break;
    case "milestone":
      // 16-bit milestone / award jingle
      tone(523, 0.09, "square", 0.16, 0);
      tone(659, 0.09, "square", 0.16, 0.08);
      tone(784, 0.09, "square", 0.16, 0.16);
      tone(1046, 0.26, "triangle", 0.24, 0.24);
      break;
    case "achievement":
      // 16-bit triumphant trophy fanfare
      tone(523, 0.08, "square", 0.16, 0);
      tone(659, 0.08, "square", 0.16, 0.07);
      tone(784, 0.08, "square", 0.18, 0.14);
      tone(1046, 0.10, "triangle", 0.22, 0.21);
      tone(1318, 0.28, "triangle", 0.24, 0.30);
      break;
    case "paidTrain":
      // Crisp coin + power-up arpeggio
      tone(988, 0.06, "square", 0.14, 0);
      tone(1318, 0.14, "triangle", 0.18, 0.06);
      break;
    case "good":
      tone(880, 0.11, "square", 0.16, 0);
      tone(1320, 0.14, "triangle", 0.18, 0.07);
      break;
    case "bad":
      tone(180, 0.28, "sawtooth", 0.22, 0, 110);
      break;
    default:
      tone(440, 0.07, "sine", 0.16);
  }
}

// ── 긴장감 북소리 레이어 ─────────────────────────────────────────
// 결승·포스트시즌·올스타/국제대회 모달이 열려 있는 동안 기존 BGM 은 유지하고 북소리만 겹친다.
// 파일 BGM 템포(측정값)에 맞춰 재생 위치 기준으로 박자를 동기화한다.
const TENSION_MODAL_SELECTOR = "[data-modal='final'], [data-modal='postseason'], [data-modal='seasonEvent'], [data-tension='1']";
const BGM_TEMPO = { "assets/audio/bgm-game.ogg": 134 };   // 32마디 = 57.31s 루프, 첫 박 0ms
const BGM_BEAT_OFFSET_SEC = 0.03;   // 청취 QA: 실제 박이 파일 시작보다 ~30ms 뒤
let tensionWatcherWired = false;
let tensionOn = false;

function currentBgmBeatClock() {
  const el = currentBgm?.el;
  const src = BGM[currentBgm?.key]?.src?.split("?")[0];
  const bpm = src ? BGM_TEMPO[src] : null;
  if (!el || el.paused || !bpm) return null;
  return { posSec: el.currentTime - BGM_BEAT_OFFSET_SEC, bpm };
}

export function syncTensionLayer() {
  if (typeof document === "undefined") return;
  const want = Boolean(document.querySelector(TENSION_MODAL_SELECTOR))
    && !isMuted() && !adPaused && !document.hidden && bgmVol() > 0.001;
  const pa = getProceduralAudio();
  if (want && !tensionOn) {
    pa.setBgmVolume(bgmVol());
    tensionOn = pa.startTensionDrums({ bpm: 134, getBeatClock: currentBgmBeatClock }) === true;
  } else if (!want && tensionOn) {
    pa.stopTensionDrums();
    tensionOn = false;
  } else if (want && tensionOn) {
    pa.setBgmVolume(bgmVol());
  }
}

function wireTensionLayerWatcher() {
  if (tensionWatcherWired || typeof MutationObserver === "undefined" || !document.body) return;
  tensionWatcherWired = true;
  new MutationObserver(records => {
    if (records.some(record => record.type === "attributes" || record.target === document.body)) {
      syncTensionLayer();
    }
  }).observe(document.body, {
    childList: true,
    attributes: true,
    attributeFilter: ["data-tension"],
    subtree: true,
  });
  syncTensionLayer();
}

// ── BGM (지연 로드 파일) ──────────────────────────────────────────
export function getCurrentBgmKey() {
  return currentBgm?.key ?? null;
}

export function playBgm(key) {
  if (!key || (!CHIPTUNE_BGM_KEYS.has(key) && !BGM[key])) { stopBgm(); return; }
  // Same audio file already active (e.g. menu -> start, shop -> dreamteam)
  if (currentBgm?.key === key || (currentBgm?.key && BGM[currentBgm.key]?.src && BGM[currentBgm.key].src === BGM[key]?.src)) {
    currentBgm.key = key;
    startPendingBgmIfReady();
    return;
  }
  const prevEl = currentBgm?.el || null;
  if (procAudio) procAudio.stopBgm();
  if (prevEl && !prevEl.paused) {
    fadeAudioVolume(prevEl, 0, 380, () => {
      if (currentBgm?.el !== prevEl) {
        try { prevEl.pause(); prevEl.currentTime = 0; } catch (_) {}
      }
    });
  } else if (prevEl) {
    try { prevEl.pause(); prevEl.currentTime = 0; } catch (_) {}
  }
  currentBgm = { key, el: null };
  startPendingBgmIfReady();
}

export function stopBgm() {
  if (procAudio) procAudio.stopBgm();
  if (!currentBgm) return;
  if (currentBgm.el) {
    const el = currentBgm.el;
    const t = bgmFadeTimers.get(el);
    if (t) { clearInterval(t); bgmFadeTimers.delete(el); }
    try { el.pause(); el.currentTime = 0; } catch (_) {}
  }
  currentBgm = null;
}

// 설정(음소거/볼륨) 변경 시 호출 — 현재 BGM 에 즉시 반영.
export function applyAudioSettings() {
  try { syncTensionLayer(); } catch (_) {}
  if (procAudio) {
    procAudio.setMuted(isMuted());
    procAudio.setVolume(sfxVol());
    procAudio.setBgmVolume(bgmVol());
  }
  if (!currentBgm) return;
  if (isMuted() || bgmVol() <= 0.001) {
    if (procAudio) procAudio.stopBgm();
    if (currentBgm.el) { try { currentBgm.el.pause(); } catch (_) {} }
    return;
  }
  startPendingBgmIfReady();
}
