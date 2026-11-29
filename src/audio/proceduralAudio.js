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
    this.muted = false;
    this._heartbeatTimer = null;
  }

  ensureContext() {
    if (this.muted || !this.AudioContextClass) return null;
    if (!this.ctx) {
      this.ctx = new this.AudioContextClass();
    }
    if (this.ctx.state === "suspended" && typeof this.ctx.resume === "function") {
      this.ctx.resume();
    }
    return this.ctx;
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.muted) this.stopClutchHeartbeat();
  }

  setVolume(vol0to1) {
    this.masterVolume = Math.max(0, Math.min(1, Number(vol0to1)));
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
}
