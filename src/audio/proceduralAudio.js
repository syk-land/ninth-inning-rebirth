// 저장 경로: results_04_추가_고도화_코드_및_파이프라인/04_proceduralAudioSfx.mjs
// 실제 프로젝트 배치 경로: src/audio/proceduralAudio.js (순수 브라우저 ES 모듈, node:* 의존성 없음)

/**
 * 외부 MP3/WAV 에셋 용량 0바이트로 동작하는 Web Audio API 프로시저럴 야구 사운드 엔진.
 * 나무배트 정타음, 미트 포구음, ABS 보더라인 판정음, 피치클록 경고음, 9회말 클러치 심장박동 등 12종 합성.
 */
export class ProceduralBaseballAudio {
  constructor(AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext) {
    this.AudioContextClass = AudioContextClass;
    this.ctx = null;
    this.masterVolume = 0.65;
    this.bgmVolume = 0.4;
    this.muted = false;
    this._gestureUnlocked = false;
    this._heartbeatTimer = null;
    this._bgmTimer = null;
    this._bgmKey = null;
    this._bgmStep = 0;
    this._bgmNextTime = 0;
    this._bgmGain = null;
  }

  markUserGestureUnlocked() { this._gestureUnlocked = true; }

  hasUserActivation() {
    if (this._gestureUnlocked || typeof window === "undefined") return true;
    const ua = globalThis.navigator?.userActivation;
    return Boolean(ua && (ua.hasBeenActive || ua.isActive));
  }

  ensureContext() {
    if (this.muted || !this.AudioContextClass || !this.hasUserActivation()) return null;
    if (!this.ctx) this.ctx = new this.AudioContextClass();
    if (this.ctx.state === "suspended" && typeof this.ctx.resume === "function") {
      const p = this.ctx.resume();
      if (p?.catch) p.catch(() => {});
    }
    return this.ctx;
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.muted) { this.stopClutchHeartbeat(); this.stopTensionDrums(); }
    this._syncBgmBus();
  }

  setVolume(vol0to1) {
    this.masterVolume = Math.max(0, Math.min(1, Number(vol0to1)));
  }

  setBgmVolume(vol0to1) {
    this.bgmVolume = Math.max(0, Math.min(1, Number(vol0to1)));
    this._syncBgmBus();
  }

  _createNoiseBuffer(ctx, durationSec) {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * (durationSec * 0.35)));
    }
    return buffer;
  }

  // 1. 나무배트 스윗스팟 정타 타격음 (타구속도 exitVeloKmh 비례 고역 공명 상승)
  playBatCrack(exitVeloKmh = 165) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq = 1550 + Math.min(200, Math.max(110, exitVeloKmh)) * 4.5;
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(380, t + 0.055);

    gain.gain.setValueAtTime(this.masterVolume * 0.9, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);

    const noise = ctx.createBufferSource();
    noise.buffer = this._createNoiseBuffer(ctx, 0.06);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(2200, t);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(this.masterVolume * 0.75, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(t);
    return true;
  }

  // 2. 먹힌 타구 나무배트 부러지는 파열음
  playBrokenBat() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    [0, 0.028, 0.052].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(920 - idx * 190, t + offset);
      osc.frequency.exponentialRampToValueAtTime(180, t + offset + 0.045);
      gain.gain.setValueAtTime(this.masterVolume * 0.55, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.05);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + offset);
      osc.stop(t + offset + 0.055);
    });
    return true;
  }

  // 3. 포수 가죽 미트 묵직한 포구음 (구속 velocityKmh 비례 저역 펀치감 증폭)
  playMittPop(velocityKmh = 152) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    const startHz = 140 + Math.max(0, velocityKmh - 130) * 2.2;
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.065);
    gain.gain.setValueAtTime(this.masterVolume * 0.85, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.085);
    const snap = ctx.createBufferSource();
    snap.buffer = this._createNoiseBuffer(ctx, 0.03);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1380, t);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(this.masterVolume * 0.5, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    snap.connect(bp).connect(sg).connect(ctx.destination);
    snap.start(t);
    return true;
  }

  // 4. 2025~2026 KBO ABS 로봇심판 스트라이크 콜 전자 알림음
  playAbsStrikeBeep(isBorderlineClip = false) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    const notes = isBorderlineClip ? [1046.5, 1567.98] : [880, 1174.66];
    notes.forEach((hz, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(hz, t + i * 0.055);
      gain.gain.setValueAtTime(this.masterVolume * 0.42, t + i * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.09);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.095);
    });
    return true;
  }

  // 5. 피치클록 5초 미만 카운트다운 틱 사운드
  playPitchClockWarning(secondsLeft = 3) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(secondsLeft <= 1 ? 1320 : 760, t);
    gain.gain.setValueAtTime(this.masterVolume * 0.25, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.045);
    return true;
  }

  // 6. 탈삼진 K 전광판 점등 사운드
  playStrikeoutSiren() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(hz, t + idx * 0.06);
      gain.gain.setValueAtTime(this.masterVolume * 0.35, t + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.06 + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + idx * 0.06);
      osc.stop(t + idx * 0.06 + 0.15);
    });
    return true;
  }

  // 7. 홈런 아치 & 구장 폭죽 브라스 팡파르
  playHomeRunFanfare() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(hz, t + idx * 0.08);
      gain.gain.setValueAtTime(this.masterVolume * 0.48, t + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.08 + 0.45);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + idx * 0.08);
      osc.stop(t + idx * 0.08 + 0.46);
    });
    return true;
  }

  // 8 & 9. 『9회말 클러치 개입』 모달 전용 저역 심장박동 루프 시작/정지
  startClutchHeartbeat(bpm = 96) {
    this.stopClutchHeartbeat();
    const beatMs = Math.round((60 / bpm) * 1000);
    const pulse = () => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = ctx.currentTime;
      [0, 0.16].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(i === 0 ? 68 : 54, t + offset);
        osc.frequency.exponentialRampToValueAtTime(32, t + offset + 0.11);
        gain.gain.setValueAtTime(this.masterVolume * (i === 0 ? 0.55 : 0.38), t + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.12);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t + offset);
        osc.stop(t + offset + 0.13);
      });
    };
    pulse();
    this._heartbeatTimer = setInterval(pulse, beatMs);
    return true;
  }

  stopClutchHeartbeat() {
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    }
  }

  // 9-b. 결승·포스트시즌·올스타 모달 전용 긴장감 북소리 레이어 (기존 BGM 위에 겹침)
  //   getBeatClock() → { posSec, bpm } | null : 파일 BGM 재생 위치에 박자를 맞춘다(없으면 자유 진행).
  startTensionDrums({ bpm = 134, getBeatClock = null } = {}) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (this._drumTimer) return true;
    const bus = ctx.createGain();
    const lvl = () => Math.max(0.0001, this.bgmVolume * 0.9);
    bus.gain.setValueAtTime(0.0001, ctx.currentTime);
    bus.gain.exponentialRampToValueAtTime(lvl(), ctx.currentTime + 1.6);
    bus.connect(ctx.destination);
    this._drumBus = bus;
    // 16분음표 스텝 패턴 (1마디 = 16스텝): 큰북 K, 작은 북 T, 림 R
    const K = [0, 6, 8, 10];          // 둥-  둥 둥둥
    const T = [12, 14, 15];           // 마디 끝 몰아치기
    const R = [4, 12];                // 2·4박 림
    let stepDur = 60 / bpm / 4;
    let nextStep = 0;
    let nextTime = ctx.currentTime + 0.05;
    let barCount = 0;
    const resync = () => {
      const clk = typeof getBeatClock === "function" ? getBeatClock() : null;
      if (!clk || !(clk.bpm > 0) || !Number.isFinite(clk.posSec)) return;
      stepDur = 60 / clk.bpm / 4;
      const stepPos = clk.posSec / stepDur;
      const nextIdx = Math.ceil(stepPos - 0.001);
      nextStep = ((nextIdx % 16) + 16) % 16;
      nextTime = ctx.currentTime + (nextIdx - stepPos) * stepDur;
    };
    resync();
    const hit = (t, freq, endFreq, dur, amp, noiseAmp, noiseHz = freq * 6) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur * 0.8);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(bus);
      osc.start(t); osc.stop(t + dur + 0.02);
      if (noiseAmp > 0) {
        const ns = ctx.createBufferSource();
        ns.buffer = this._drumNoise || (this._drumNoise = this._createNoiseBuffer(ctx, 0.12));
        const bp = ctx.createBiquadFilter(); const ng = ctx.createGain();
        bp.type = "bandpass"; bp.frequency.setValueAtTime(noiseHz, t); bp.Q.value = 0.9;
        ng.gain.setValueAtTime(noiseAmp, t);
        ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
        ns.connect(bp).connect(ng).connect(bus);
        ns.start(t); ns.stop(t + 0.1);
      }
    };
    const tick = () => {
      if (!this.ctx || this.muted) return;
      const horizon = ctx.currentTime + 0.25;
      while (nextTime < horizon) {
        const st = nextStep;
        if (nextTime > ctx.currentTime - 0.01) {
          // 큰북: 초저역 대신 100~150Hz 펀치 + 어택 클릭 (모바일 스피커 대응)
          if (K.includes(st)) hit(nextTime, st === 0 ? 150 : 135, 72, st === 0 ? 0.42 : 0.32, st === 0 ? 0.5 : 0.38, 0.22, 1800);
          // 작은북·림: 1~5kHz 대역을 살려 BGM 위로 들리게
          if (T.includes(st) && (barCount % 2 === 1 || st !== 15)) hit(nextTime, 220, 160, 0.16, 0.42, 0.75, 2600);
          if (R.includes(st)) hit(nextTime, 520, 380, 0.05, 0.25, 0.6, 3800);
        }
        nextStep = (st + 1) % 16;
        if (nextStep === 0) {
          barCount += 1;
          nextTime += stepDur;
          if (barCount % 4 === 0) resync();   // 4마디마다 BGM 위치에 재동기(루프 되감기 대응)
        } else {
          nextTime += stepDur;
        }
      }
      try { bus.gain.setTargetAtTime(lvl(), ctx.currentTime, 0.2); } catch (_) {}
    };
    tick();
    this._drumTimer = setInterval(tick, 90);
    return true;
  }

  stopTensionDrums() {
    if (this._drumTimer) { clearInterval(this._drumTimer); this._drumTimer = null; }
    const bus = this._drumBus; this._drumBus = null;
    if (bus && this.ctx) {
      const t = this.ctx.currentTime;
      try {
        bus.gain.cancelScheduledValues(t);
        bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), t);
        bus.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      } catch (_) {}
      setTimeout(() => { try { bus.disconnect(); } catch (_) {} }, 800);
    }
  }

  // 10. 전생 숙적(nemesisLedger) 마주보기 경고 스팅어
  playNemesisWarningSting() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    [220, 207.65, 196.0].forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(hz, t + idx * 0.11);
      gain.gain.setValueAtTime(this.masterVolume * 0.45, t + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.11 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + idx * 0.11);
      osc.stop(t + idx * 0.11 + 0.23);
    });
    return true;
  }

  // 11. 선수 카드 등급 진화(노말 -> 시그니처) 프리즘 아르페지오
  playCardTierUpgrade() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    [587.33, 739.99, 880, 1174.66, 1479.98].forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(hz, t + idx * 0.055);
      gain.gain.setValueAtTime(this.masterVolume * 0.4, t + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.055 + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + idx * 0.055);
      osc.stop(t + idx * 0.055 + 0.30);
    });
    return true;
  }

  // 12. 만원 관중 함성 서지(Crowd Roar)
  playCrowdCheer(durationSec = 0.8) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this._createNoiseBuffer(ctx, durationSec);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1100, t);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, t);
    gain.gain.linearRampToValueAtTime(this.masterVolume * 0.5, t + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.001, t + durationSec);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(t);
    return true;
  }

  // 13~16. 타구음 4단계 차등화 (1B / 2B / 3B / HR) + 헛스윙·파울 보강
  playBatSingle(exitVeloKmh = 152) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1620 + Math.min(180, exitVeloKmh) * 2.8, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.05);
    g.gain.setValueAtTime(this.masterVolume * 0.78, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
    osc.connect(g).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.072);
    const ns = ctx.createBufferSource();
    ns.buffer = this._createNoiseBuffer(ctx, 0.05);
    const bp = ctx.createBiquadFilter(), ng = ctx.createGain();
    bp.type = "bandpass"; bp.frequency.setValueAtTime(2400, t);
    ng.gain.setValueAtTime(this.masterVolume * 0.62, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    ns.connect(bp).connect(ng).connect(ctx.destination);
    ns.start(t);
    return true;
  }

  playBatDouble(exitVeloKmh = 164) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    this.playBatCrack(exitVeloKmh);
    [523.25, 659.25].forEach((hz, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "square";
      o.frequency.setValueAtTime(hz, t + 0.03 + i * 0.055);
      g.gain.setValueAtTime(this.masterVolume * 0.24, t + 0.03 + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.17 + i * 0.055);
      o.connect(g).connect(ctx.destination);
      o.start(t + 0.03 + i * 0.055); o.stop(t + 0.18 + i * 0.055);
    });
    this._roar(ctx, 0.58, 0.34, 1150);
    return true;
  }

  playBatTriple(exitVeloKmh = 172) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    this.playBatCrack(exitVeloKmh);
    const wh = ctx.createBufferSource();
    wh.buffer = this._createNoiseBuffer(ctx, 0.24);
    const bp = ctx.createBiquadFilter(), wg = ctx.createGain();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(900, t + 0.02);
    bp.frequency.exponentialRampToValueAtTime(2800, t + 0.22);
    wg.gain.setValueAtTime(this.masterVolume * 0.42, t + 0.02);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    wh.connect(bp).connect(wg).connect(ctx.destination);
    wh.start(t + 0.02);
    [587.33, 783.99, 987.77].forEach((hz, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(hz, t + 0.035 + i * 0.05);
      g.gain.setValueAtTime(this.masterVolume * 0.28, t + 0.035 + i * 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.21 + i * 0.05);
      o.connect(g).connect(ctx.destination);
      o.start(t + 0.035 + i * 0.05); o.stop(t + 0.22 + i * 0.05);
    });
    this._roar(ctx, 0.92, 0.48, 1380);
    return true;
  }

  playBatHomerun(exitVeloKmh = 180) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    this.playBatCrack(exitVeloKmh);
    const sub = ctx.createOscillator(), sg = ctx.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(185, t);
    sub.frequency.exponentialRampToValueAtTime(46, t + 0.22);
    sg.gain.setValueAtTime(this.masterVolume * 0.92, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    sub.connect(sg).connect(ctx.destination);
    sub.start(t); sub.stop(t + 0.25);
    this.playHomeRunFanfare();
    this._roar(ctx, 1.45, 0.68, 1650);
    return true;
  }

  playSwingMiss() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    const ns = ctx.createBufferSource();
    ns.buffer = this._createNoiseBuffer(ctx, 0.17);
    const flt = ctx.createBiquadFilter(), g = ctx.createGain();
    flt.type = "bandpass"; flt.Q.value = 1.8;
    flt.frequency.setValueAtTime(1550, t);
    flt.frequency.exponentialRampToValueAtTime(280, t + 0.16);
    g.gain.setValueAtTime(0.005, t);
    g.gain.linearRampToValueAtTime(this.masterVolume * 0.58, t + 0.035);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    ns.connect(flt).connect(g).connect(ctx.destination);
    ns.start(t);
    return true;
  }

  playFoulTick() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(2750, t);
    o.frequency.exponentialRampToValueAtTime(920, t + 0.038);
    g.gain.setValueAtTime(this.masterVolume * 0.62, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + 0.05);
    const ns = ctx.createBufferSource();
    ns.buffer = this._createNoiseBuffer(ctx, 0.035);
    const hp = ctx.createBiquadFilter(), ng = ctx.createGain();
    hp.type = "highpass"; hp.frequency.setValueAtTime(3200, t);
    ng.gain.setValueAtTime(this.masterVolume * 0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    ns.connect(hp).connect(ng).connect(ctx.destination);
    ns.start(t);
    return true;
  }

  _roar(ctx, dur, scale, cutoff) {
    const t = ctx.currentTime;
    const ns = ctx.createBufferSource();
    ns.buffer = this._createNoiseBuffer(ctx, dur);
    const lp = ctx.createBiquadFilter(), g = ctx.createGain();
    lp.type = "lowpass"; lp.frequency.setValueAtTime(cutoff, t);
    g.gain.setValueAtTime(0.008, t);
    g.gain.linearRampToValueAtTime(this.masterVolume * scale, t + Math.min(0.16, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    ns.connect(lp).connect(g).connect(ctx.destination);
    ns.start(t);
  }

  // 17. 16-bit 레트로 야구 칩튠 BGM 3종 시퀀서 (타이틀 menu / 주간 game / 결승전 final)
  _syncBgmBus() {
    if (!this._bgmGain || !this.ctx) return;
    const target = (this.muted || this.bgmVolume <= 0.001) ? 0.0001 : Math.max(0.0001, this.bgmVolume * 0.28);
    try { this._bgmGain.gain.setValueAtTime(target, this.ctx.currentTime); } catch (_) { this._bgmGain.gain.value = target; }
  }

  startBgm(key = "menu", vol0to1 = null) {
    const resolved = (key === "title" || key === "menu" || key === "start" || key === "shop") ? "menu"
      : (key === "final" || key === "finals" || key === "clutch") ? "final"
      : (key === "game" || key === "weekly" || key === "homerunderby") ? "game" : null;
    if (!resolved) { this.stopBgm(); return false; }
    if (vol0to1 != null) this.bgmVolume = Math.max(0, Math.min(1, Number(vol0to1)));
    const ctx = this.ensureContext();
    if (!ctx || this.bgmVolume <= 0.001) return false;
    if (this._bgmKey === resolved && this._bgmTimer) { this._syncBgmBus(); return true; }

    this.stopBgm();
    this._bgmKey = resolved;
    this._bgmStep = 0;
    this._bgmNextTime = ctx.currentTime + 0.04;
    if (!this._bgmGain || this._bgmGain._ctx !== ctx) {
      this._bgmGain = ctx.createGain();
      this._bgmGain._ctx = ctx;
      this._bgmGain.connect(ctx.destination);
    }
    this._syncBgmBus();

    const tick = () => {
      if (!this._bgmKey || this.muted || this.bgmVolume <= 0.001) return;
      if (typeof document !== "undefined" && document.hidden) return;
      const c = this.ctx;
      if (!c || c.state !== "running") return;
      const tr = CHIPTUNE_TRACKS[this._bgmKey];
      const stepSec = (60 / tr.bpm) / 2;
      if (this._bgmNextTime < c.currentTime - 0.08) this._bgmNextTime = c.currentTime + 0.03;
      while (this._bgmNextTime < c.currentTime + 0.22) {
        this._scheduleBgmStep(c, this._bgmGain, tr, this._bgmStep, this._bgmNextTime, stepSec);
        this._bgmStep = (this._bgmStep + 1) % tr.lead.length;
        this._bgmNextTime += stepSec;
      }
    };
    tick();
    this._bgmTimer = setInterval(tick, 90);
    return true;
  }

  stopBgm() {
    if (this._bgmTimer) { clearInterval(this._bgmTimer); this._bgmTimer = null; }
    this._bgmKey = null;
    if (this._bgmGain && this.ctx) {
      try { this._bgmGain.gain.setValueAtTime(0.0001, this.ctx.currentTime); } catch (_) {}
    }
  }

  _scheduleBgmStep(ctx, bus, tr, i, when, stepSec) {
    const voice = (note, wave, peak, gate, lpHz) => {
      const hz = NOTE_HZ[note];
      if (!hz) return;
      const o = ctx.createOscillator(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = wave; o.frequency.setValueAtTime(hz, when);
      flt.type = "lowpass"; flt.frequency.setValueAtTime(lpHz, when);
      const dur = Math.max(0.04, stepSec * gate);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(peak, when + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      o.connect(flt).connect(g).connect(bus);
      o.start(when); o.stop(when + dur + 0.015);
    };
    voice(tr.lead[i], tr.leadWave, 0.34, 0.82, tr.leadWave === "sawtooth" ? 2400 : 3100);
    voice(tr.harm[i], tr.harmWave, 0.17, 0.74, 2400);
    voice(tr.bass[i], "triangle", 0.38, 0.88, 1200);
    const d = tr.drums[i % tr.drums.length];
    if (d === "K") {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(125, when);
      o.frequency.exponentialRampToValueAtTime(42, when + 0.065);
      g.gain.setValueAtTime(0.35, when); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.075);
      o.connect(g).connect(bus); o.start(when); o.stop(when + 0.08);
    } else if (d === "S" || d === "H") {
      const ns = ctx.createBufferSource();
      const dur = d === "S" ? 0.07 : 0.028;
      ns.buffer = this._createNoiseBuffer(ctx, dur);
      const flt = ctx.createBiquadFilter(), g = ctx.createGain();
      flt.type = d === "S" ? "bandpass" : "highpass";
      flt.frequency.setValueAtTime(d === "S" ? 1900 : 5200, when);
      g.gain.setValueAtTime(d === "S" ? 0.23 : 0.09, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      ns.connect(flt).connect(g).connect(bus); ns.start(when);
    }
  }
}

const NOTE_HZ = {
  "-": 0, C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.00, A2: 110.00, Bb2: 116.54, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00, Bb3: 233.08, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, Bb4: 466.16, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, Bb5: 932.33, B5: 987.77,
  C6: 1046.50, D6: 1174.66, E6: 1318.51,
};

const CHIPTUNE_TRACKS = {
  menu: {
    bpm: 116, leadWave: "square", harmWave: "triangle",
    lead: "G4 C5 E5 G5 G5 F5 E5 D5 C5 E5 A5 G5 E5 C5 D5 - F4 A4 C5 F5 E5 D5 C5 A4 G4 B4 D5 G5 F5 D5 B4 -".split(" "),
    harm: "E4 G4 C5 E5 E5 D5 C5 B4 A4 C5 E5 E5 C5 A4 B4 - C4 F4 A4 C5 C5 A4 G4 F4 D4 G4 B4 D5 D5 B4 G4 -".split(" "),
    bass: "C3 - G2 C3 C3 - G2 B2 A2 - E2 A2 A2 - E2 G2 F2 - C3 F2 F2 - C3 E2 G2 - D3 G2 G2 A2 B2 G2".split(" "),
    drums: "KHSHKKSHKHSHKHSSKHSHKKSHKHSHKSKS",
  },
  game: {
    bpm: 132, leadWave: "square", harmWave: "triangle",
    lead: "F5 - A5 F5 C6 A5 G5 F5 E5 G5 C6 G5 Bb5 A5 G5 - D5 F5 A5 D6 C6 A5 F5 D5 G5 A5 Bb5 G5 C6 - G5 E5".split(" "),
    harm: "A4 - C5 A4 F5 C5 Bb4 A4 G4 C5 E5 C5 E5 F5 E5 - F4 A4 D5 F5 F5 C5 A4 F4 Bb4 C5 D5 Bb4 E5 - C5 Bb4".split(" "),
    bass: "F2 C3 F2 C3 F2 C3 A2 C3 C3 G2 C3 G2 C3 G2 Bb2 C3 D3 A2 D3 A2 F2 C3 F2 A2 G2 D3 Bb2 G2 C3 C3 G2 C2".split(" "),
    drums: "KHSHKHSHKHSHKKSHKHSHKHSHKKSHKSKS",
  },
  final: {
    bpm: 152, leadWave: "sawtooth", harmWave: "square",
    lead: "D5 D5 F5 G5 A5 - Bb5 A5 G5 F5 E5 F5 G5 E5 C5 A4 Bb4 D5 F5 Bb5 A5 G5 F5 E5 A4 C5 E5 A5 A5 G5 F5 E5".split(" "),
    harm: "A4 A4 D5 E5 F5 - G5 F5 E5 D5 C5 D5 E5 C5 G4 E4 F4 Bb4 D5 F5 F5 E5 D5 C5 E4 A4 C5 E5 E5 E5 D5 C5".split(" "),
    bass: "D2 D3 D2 D3 D2 D3 F2 G2 C2 C3 C2 C3 C2 C3 E2 C2 Bb2 F2 Bb2 F2 G2 D3 G2 Bb2 A2 E2 A2 E2 A2 B2 C3 A2".split(" "),
    drums: "KHSHKKSHKHSHKSKSKHSHKKSHKSKSKSSS",
  },
};
