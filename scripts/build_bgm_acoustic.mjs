import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const SCORE_PATH = "/root/.agy-slot4/.gemini/antigravity-cli/brain/1db8d724-8fcc-43e7-959b-b668e857c1d8/scratch/gemini_bgm_score.json";
const AUDIO_DIR = "/home/syk4441/ninth-inning-rebirth/assets/audio";
const SF2_PATH = "/usr/share/sounds/sf2/FluidR3_GM.sf2";
const TMP_DIR = "/tmp/bgm_acoustic_build";
fs.mkdirSync(TMP_DIR, { recursive: true });

const PPQ = 480; // Ticks per quarter note (1 8th note = 240 ticks)
const EIGHTH = PPQ / 2;

// ── Minimal, spec-compliant Type-1 Standard MIDI File Writer ──
function vlq(n) {
  let v = Math.max(0, Math.floor(n));
  const out = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    out.push((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return out.reverse();
}

function encodeTrack(events) {
  // events: [{ tick, bytes }]
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  const data = [];
  let prev = 0;
  for (const ev of events) {
    const t = Math.max(prev, Math.round(ev.tick));
    data.push(...vlq(t - prev), ...ev.bytes);
    prev = t;
  }
  // End of track
  data.push(0x00, 0xff, 0x2f, 0x00);
  const buf = Buffer.alloc(8 + data.length);
  buf.write("MTrk", 0);
  buf.writeUInt32BE(data.length, 4);
  Buffer.from(data).copy(buf, 8);
  return buf;
}

function buildMidiFile(bpm, tracksEvents) {
  const usPerBeat = Math.round(60_000_000 / bpm);
  const metaTrack = [
    { tick: 0, order: 0, bytes: [0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff] },
    { tick: 0, order: 1, bytes: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] },
  ];
  const allTracks = [metaTrack, ...tracksEvents].map(encodeTrack);
  const header = Buffer.alloc(14);
  header.write("MThd", 0);
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(1, 8); // Format 1
  header.writeUInt16BE(allTracks.length, 10);
  header.writeUInt16BE(PPQ, 12);
  return Buffer.concat([header, ...allTracks]);
}

function makeTrackHelper(ch, program, { vol = 100, pan = 64, reverb = 45, chorus = 18 } = {}) {
  const evs = [];
  if (ch !== 9) {
    evs.push({ tick: 0, order: 1, bytes: [0xc0 | ch, program & 0x7f] });
  }
  evs.push({ tick: 0, order: 2, bytes: [0xb0 | ch, 7, Math.min(127, Math.max(0, vol))] });
  evs.push({ tick: 0, order: 3, bytes: [0xb0 | ch, 10, Math.min(127, Math.max(0, pan))] });
  evs.push({ tick: 0, order: 4, bytes: [0xb0 | ch, 91, Math.min(127, Math.max(0, reverb))] });
  evs.push({ tick: 0, order: 5, bytes: [0xb0 | ch, 93, Math.min(127, Math.max(0, chorus))] });
  evs.push({ tick: 0, order: 6, bytes: [0xb0 | ch, 11, 115] }); // Expression

  return {
    evs,
    cc(tick, ctrl, val) {
      evs.push({ tick: Math.max(0, tick), order: 8, bytes: [0xb0 | ch, ctrl & 0x7f, Math.min(127, Math.max(0, Math.round(val)))] });
    },
    note(startTick, durTick, midi, vel = 90) {
      const m = Math.min(120, Math.max(24, Math.round(midi)));
      const v = Math.min(127, Math.max(12, Math.round(vel)));
      const s = Math.max(0, Math.round(startTick));
      const e = Math.max(s + 20, Math.round(startTick + Math.max(25, durTick)));
      evs.push({ tick: s, order: 20, bytes: [0x90 | ch, m, v] });
      evs.push({ tick: e, order: 10, bytes: [0x80 | ch, m, 0] });
    },
  };
}

// Deterministic subtle humanize jitter
function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function swingTick(step8, swingRatio = 0.5) {
  const barStep = step8 % 2;
  const basePair = Math.floor(step8 / 2) * (EIGHTH * 2);
  if (barStep === 0) return basePair;
  // Smooth swing on offbeat 8ths (or fractional steps)
  const frac = step8 - Math.floor(step8);
  const offPos = EIGHTH * 2 * swingRatio;
  return basePair + offPos + frac * EIGHTH;
}

function stepToTick(step8, swingRatio = 0.5) {
  if (swingRatio <= 0.505) return step8 * EIGHTH;
  const whole = Math.floor(step8);
  const frac = step8 - whole;
  const t0 = swingTick(whole, swingRatio);
  const t1 = swingTick(whole + 1, swingRatio);
  return t0 + (t1 - t0) * frac;
}

// ── Arranger: Turn Gemini's 4-bar motifs into full 24/32-bar lush acoustic songs ──
const scoreData = JSON.parse(fs.readFileSync(SCORE_PATH, "utf8"));

const TRACK_CONFIGS = {
  "bgm-menu": {
    bpm: 118, // Warm nostalgic morning pace
    swing: 0.50,
    totalBars: 32,
    sectionOrder: [
      { key: "A_morning_diamond_4bars", role: "A1", energy: 0.72 },
      { key: "A_morning_diamond_4bars", role: "A2", energy: 0.80, varShift: 1 },
      { key: "A_morning_diamond_4bars", role: "Ap1", energy: 0.88, addLayer: true },
      { key: "A_morning_diamond_4bars", role: "Ap2", energy: 0.92, addLayer: true, varShift: 2 },
      { key: "B_rebirth_vow_4bars",     role: "B1", energy: 0.86, addLayer: true },
      { key: "B_rebirth_vow_4bars",     role: "B2", energy: 0.94, addLayer: true, varShift: 1 },
      { key: "C_soaring_fanfare_4bars", role: "C1", energy: 0.98, climax: true },
      { key: "C_soaring_fanfare_4bars", role: "C2", energy: 1.00, climax: true, turnaround: true },
    ],
    instruments: {
      leadA:   { prog: 0,  vol: 102, pan: 58, reverb: 62, chorus: 18 }, // Acoustic Grand Piano
      leadB:   { prog: 73, vol: 84,  pan: 74, reverb: 68, chorus: 24 }, // Warm Flute (soft lyrical layer)
      horn:    { prog: 60, vol: 78,  pan: 46, reverb: 66, chorus: 15 }, // Warm French Horn
      guitar:  { prog: 24, vol: 86,  pan: 36, reverb: 54, chorus: 14 }, // Acoustic Nylon Guitar arpeggio
      strings: { prog: 48, vol: 66,  pan: 64, reverb: 76, chorus: 26 }, // String Ensemble 1 warm pad
      bass:    { prog: 33, vol: 92,  pan: 64, reverb: 22, chorus: 8  }, // Electric Finger Bass
      drumStyle: "soft_pop",
    },
  },
  "bgm-shop": {
    bpm: 110, // Smooth city-pop jazz lounge
    swing: 0.58,
    totalBars: 24,
    sectionOrder: [
      { key: "A_kairo_lounge_4bars",        role: "A1", energy: 0.76 },
      { key: "A_kairo_lounge_4bars",        role: "A2", energy: 0.84, varShift: 1 },
      { key: "B_funky_scout_walk_4bars",    role: "B1", energy: 0.88, addLayer: true },
      { key: "B_funky_scout_walk_4bars",    role: "B2", energy: 0.92, addLayer: true, varShift: 1 },
      { key: "C_locker_call_response_4bars",role: "C1", energy: 0.94, climax: true },
      { key: "C_locker_call_response_4bars",role: "C2", energy: 0.90, climax: true, turnaround: true },
    ],
    instruments: {
      leadA:   { prog: 11, vol: 98,  pan: 72, reverb: 58, chorus: 22 }, // Vibraphone
      leadB:   { prog: 59, vol: 76,  pan: 52, reverb: 60, chorus: 14 }, // Muted Trumpet (jazzy response)
      horn:    { prog: 4,  vol: 88,  pan: 44, reverb: 56, chorus: 30 }, // Rhodes Electric Piano 1
      guitar:  { prog: 26, vol: 78,  pan: 86, reverb: 48, chorus: 14 }, // Jazz Electric Guitar comping
      strings: { prog: 49, vol: 58,  pan: 64, reverb: 72, chorus: 22 }, // Slow Warm Strings
      bass:    { prog: 32, vol: 96,  pan: 64, reverb: 20, chorus: 6  }, // Acoustic Upright Bass
      drumStyle: "jazz_lounge",
    },
  },
  "bgm-game": {
    bpm: 134, // Catchy sunny acoustic big-band swing-pop
    swing: 0.53,
    totalBars: 32,
    sectionOrder: [
      { key: "A_jikkyo_stadium_cheer_4bars", role: "A1", energy: 0.80 },
      { key: "A_jikkyo_stadium_cheer_4bars", role: "A2", energy: 0.86, varShift: 1 },
      { key: "A_jikkyo_stadium_cheer_4bars", role: "Ap1", energy: 0.92, addLayer: true },
      { key: "A_jikkyo_stadium_cheer_4bars", role: "Ap2", energy: 0.95, addLayer: true, varShift: 2 },
      { key: "B_sweat_training_4bars",       role: "B1", energy: 0.86, addLayer: true },
      { key: "B_sweat_training_4bars",       role: "B2", energy: 0.94, addLayer: true, varShift: 1 },
      { key: "C_pennant_chorus_4bars",       role: "C1", energy: 0.98, climax: true },
      { key: "C_pennant_chorus_4bars",       role: "C2", energy: 1.00, climax: true, turnaround: true },
    ],
    instruments: {
      leadA:   { prog: 1,  vol: 98,  pan: 54, reverb: 48, chorus: 14 }, // Bright Acoustic Piano
      leadB:   { prog: 65, vol: 88,  pan: 74, reverb: 52, chorus: 16 }, // Warm Alto Sax
      horn:    { prog: 61, vol: 78,  pan: 42, reverb: 54, chorus: 14 }, // Warm Brass Section
      guitar:  { prog: 25, vol: 82,  pan: 88, reverb: 42, chorus: 10 }, // Steel Acoustic Guitar strum
      strings: { prog: 17, vol: 64,  pan: 36, reverb: 56, chorus: 24 }, // Percussive/Jazz Organ warm backing
      bass:    { prog: 33, vol: 96,  pan: 64, reverb: 18, chorus: 6  }, // Finger Electric Bass
      drumStyle: "upbeat_acoustic",
    },
  },
  "bgm-derby": {
    bpm: 144, // Joyful live brass funk / ska home-run festival
    swing: 0.52,
    totalBars: 24,
    sectionOrder: [
      { key: "A_slugger_riff_4bars",       role: "A1", energy: 0.86 },
      { key: "A_slugger_riff_4bars",       role: "A2", energy: 0.92, varShift: 1 },
      { key: "B_launch_angle_climb_4bars", role: "B1", energy: 0.92, addLayer: true },
      { key: "B_launch_angle_climb_4bars", role: "B2", energy: 0.98, addLayer: true, varShift: 1 },
      { key: "C_fireworks_festival_4bars", role: "C1", energy: 1.00, climax: true },
      { key: "C_fireworks_festival_4bars", role: "C2", energy: 1.00, climax: true, turnaround: true },
    ],
    instruments: {
      leadA:   { prog: 56, vol: 92,  pan: 54, reverb: 50, chorus: 14 }, // Live Trumpet
      leadB:   { prog: 66, vol: 90,  pan: 74, reverb: 52, chorus: 16 }, // Tenor Sax
      horn:    { prog: 61, vol: 82,  pan: 40, reverb: 54, chorus: 16 }, // Brass Section punches
      guitar:  { prog: 27, vol: 86,  pan: 88, reverb: 40, chorus: 12 }, // Clean Funky Electric Guitar
      strings: { prog: 1,  vol: 76,  pan: 34, reverb: 46, chorus: 10 }, // Bright Piano rhythmic comp
      bass:    { prog: 33, vol: 98,  pan: 64, reverb: 16, chorus: 8  }, // Groovy Finger Bass
      drumStyle: "funk_festival",
    },
  },
  "bgm-clutch": {
    bpm: 146, // Cinematic live symphony orchestra 9th-inning finale
    swing: 0.50,
    totalBars: 32,
    sectionOrder: [
      { key: "A_bases_loaded_tension_4bars", role: "A1", energy: 0.80 },
      { key: "A_bases_loaded_tension_4bars", role: "A2", energy: 0.86, varShift: 1 },
      { key: "A_bases_loaded_tension_4bars", role: "Ap1", energy: 0.92, addLayer: true },
      { key: "A_bases_loaded_tension_4bars", role: "Ap2", energy: 0.96, addLayer: true, varShift: 1 },
      { key: "B_full_count_surge_4bars",     role: "B1", energy: 0.94, addLayer: true },
      { key: "B_full_count_surge_4bars",     role: "B2", energy: 0.98, addLayer: true, varShift: 1 },
      { key: "C_ninth_inning_miracle_4bars", role: "C1", energy: 1.00, climax: true },
      { key: "C_ninth_inning_miracle_4bars", role: "C2", energy: 1.00, climax: true, turnaround: true },
    ],
    instruments: {
      leadA:   { prog: 40, vol: 94,  pan: 52, reverb: 68, chorus: 18 }, // Solo Violin
      leadB:   { prog: 60, vol: 92,  pan: 74, reverb: 70, chorus: 16 }, // Heroic French Horn
      horn:    { prog: 56, vol: 84,  pan: 44, reverb: 68, chorus: 14 }, // Orchestral Trumpet fanfare
      guitar:  { prog: 45, vol: 86,  pan: 82, reverb: 62, chorus: 14 }, // Pizzicato Strings ostinato
      strings: { prog: 48, vol: 82,  pan: 64, reverb: 78, chorus: 24 }, // Lush Symphony String Ensemble
      bass:    { prog: 42, vol: 94,  pan: 58, reverb: 58, chorus: 12 }, // Cello / Contrabass drive
      timpani: { prog: 47, vol: 94,  pan: 68, reverb: 66, chorus: 8  }, // Orchestral Timpani
      drumStyle: "cinematic_march",
    },
  },
};

function addDrumsFor4Bars(drums, baseBar, style, { energy, climax, fillAtEnd, rand }) {
  for (let b = 0; b < 4; b++) {
    const barIdx = baseBar + b;
    const isLastBar = b === 3;
    for (let s = 0; s < 8; s++) {
      const step = barIdx * 8 + s;
      const t = stepToTick(step, style === "jazz_lounge" ? 0.58 : (style === "upbeat_acoustic" ? 0.53 : 0.50));
      const jit = Math.round((rand() - 0.5) * 10);

      // Crash on section entry
      if (b === 0 && s === 0 && (climax || energy >= 0.88)) {
        drums.note(t, EIGHTH * 3, 49, Math.round(78 * energy)); // Crash Cymbal 1
      }

      // Fill on last 2 beats of 4-bar block
      if (isLastBar && fillAtEnd && s >= 4) {
        if (style === "jazz_lounge") {
          if (s === 4) drums.note(t + jit, EIGHTH, 37, 56); // Rimshot
          if (s === 6) drums.note(t + jit, EIGHTH, 38, 62);
          if (s === 7) drums.note(t + jit, EIGHTH * 0.7, 45, 64); // Low Tom
          continue;
        }
        // Smooth descending acoustic tom fill
        const toms = [48, 47, 45, 43];
        const tom = toms[s - 4] ?? 43;
        drums.note(t + jit, EIGHTH * 0.7, tom, Math.round((70 + (s - 4) * 7) * energy));
        if (s === 6 || s === 7) {
          drums.note(t + EIGHTH * 0.5 + jit, EIGHTH * 0.45, s === 6 ? 38 : 41, Math.round(68 * energy));
        }
        continue;
      }

      if (style === "soft_pop") {
        // Gentle warm ballad/morning pop groove
        if (s === 0 || (s === 4 && energy > 0.82)) drums.note(t + jit, EIGHTH, 36, Math.round(74 * energy));
        if (s === 2 || s === 6) drums.note(t + jit, EIGHTH, energy > 0.85 ? 38 : 37, Math.round(64 * energy)); // Rimshot -> soft snare
        // Soft ride / shaker
        drums.note(t + jit, EIGHTH * 0.6, climax ? 51 : 42, Math.round((s % 2 === 0 ? 48 : 34) * energy));
        if (energy > 0.84) drums.note(t + jit, EIGHTH * 0.4, 70, 32); // Maracas/shaker texture
      } else if (style === "jazz_lounge") {
        // Smooth swung jazz ride + gentle kick + rimshot
        if (s === 0 || s === 5) drums.note(t + jit, EIGHTH, 36, Math.round(64 * energy));
        if (s === 2 || s === 6) drums.note(t + jit, EIGHTH, 37, Math.round(58 * energy)); // Cross-stick rim
        // Classic jazz ride pattern (1, 2, 2&, 3, 4, 4&)
        if (s === 0 || s === 2 || s === 3 || s === 4 || s === 6 || s === 7) {
          drums.note(t + jit, EIGHTH * 0.7, 51, Math.round((s % 2 === 0 ? 56 : 42) * energy));
        }
        if (s === 2 || s === 6) drums.note(t + jit, EIGHTH * 0.5, 44, 46); // Pedal hi-hat chick
      } else if (style === "upbeat_acoustic") {
        // Catchy sunny acoustic pop/big-band groove
        if (s === 0 || s === 3 || s === 4) drums.note(t + jit, EIGHTH, 36, Math.round(86 * energy));
        if (s === 2 || s === 6) {
          drums.note(t + jit, EIGHTH, 38, Math.round(78 * energy));
          if (climax || energy > 0.88) drums.note(t + jit + 6, EIGHTH * 0.6, 39, Math.round(54 * energy)); // Stadium handclap
        }
        drums.note(t + jit, EIGHTH * 0.5, climax ? 51 : (s === 7 ? 46 : 42), Math.round((s % 2 === 0 ? 58 : 40) * energy));
        if (climax && s % 2 === 0) drums.note(t + jit, EIGHTH * 0.5, 54, 44); // Tambourine sparkle
      } else if (style === "funk_festival") {
        // Punchy brass funk & ska festival groove
        if (s === 0 || s === 2 || s === 4 || s === 6) drums.note(t + jit, EIGHTH, 36, Math.round(90 * energy));
        if (s === 2 || s === 6) {
          drums.note(t + jit, EIGHTH, 38, Math.round(86 * energy));
          drums.note(t + jit + 5, EIGHTH * 0.6, 39, Math.round(64 * energy)); // Crowd clap
        }
        drums.note(t + jit, EIGHTH * 0.45, (s === 3 || s === 7) ? 46 : 42, Math.round((s % 2 === 0 ? 60 : 46) * energy));
        drums.note(t + jit, EIGHTH * 0.4, 54, Math.round((s % 2 === 0 ? 48 : 34) * energy)); // Tambourine
      } else if (style === "cinematic_march") {
        // 9th-inning orchestral percussion (driving snare march + deep kick + crowd stomp)
        if (s === 0 || s === 3 || s === 4 || (climax && s === 6)) {
          drums.note(t + jit, EIGHTH, 36, Math.round(92 * energy));
        }
        if (s === 2 || s === 6) {
          drums.note(t + jit, EIGHTH, 38, Math.round(84 * energy));
          if (climax) drums.note(t + jit + 4, EIGHTH * 0.6, 39, Math.round(58 * energy));
        } else if (energy > 0.85 && (s === 1 || s === 5 || s === 7)) {
          // Soft orchestral marching snare ghost notes
          drums.note(t + jit, EIGHTH * 0.5, 38, Math.round(44 * energy));
        }
        if (s % 2 === 0) drums.note(t + jit, EIGHTH * 0.6, climax ? 51 : 42, Math.round(48 * energy));
      }
    }
  }
}

function buildMidiForTrack(trackId) {
  const cfg = TRACK_CONFIGS[trackId];
  const score = scoreData.tracks[trackId];
  const rand = seededRand(trackId.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7));

  const chLeadA   = makeTrackHelper(0, cfg.instruments.leadA.prog, cfg.instruments.leadA);
  const chLeadB   = makeTrackHelper(1, cfg.instruments.leadB.prog, cfg.instruments.leadB);
  const chHorn    = makeTrackHelper(2, cfg.instruments.horn.prog, cfg.instruments.horn);
  const chGuitar  = makeTrackHelper(3, cfg.instruments.guitar.prog, cfg.instruments.guitar);
  const chStrings = makeTrackHelper(4, cfg.instruments.strings.prog, cfg.instruments.strings);
  const chBass    = makeTrackHelper(5, cfg.instruments.bass.prog, cfg.instruments.bass);
  const chTimpani = cfg.instruments.timpani ? makeTrackHelper(6, cfg.instruments.timpani.prog, cfg.instruments.timpani) : null;
  const chDrums   = makeTrackHelper(9, 0, { vol: 92, pan: 64, reverb: 42, chorus: 0 });

  let barCursor = 0;
  cfg.sectionOrder.forEach((secSpec, idx) => {
    const sec = score.sections[secSpec.key];
    const baseBar = barCursor;
    const baseStep = baseBar * 8;
    const { energy, addLayer, climax, varShift = 0, turnaround = false } = secSpec;

    // 1) Lead melody (with warm expressive phrasing + gentle octave/harmony doubling on A'/C)
    for (const [st, dur, midi, vel01] of sec.leadMotif) {
      if (!midi) continue;
      let noteMidi = midi;
      // Subtle melodic variation on repeat 4-bar phrase for musical freshness
      if (varShift === 1 && st >= 24 && st < 30) noteMidi += 0;
      const tStart = stepToTick(baseStep + st, cfg.swing) + Math.round((rand() - 0.5) * 10);
      const tEnd = stepToTick(baseStep + st + dur, cfg.swing);
      const durTick = Math.max(40, (tEnd - tStart) * 0.94);
      const vel = Math.round((vel01 ?? 0.88) * 102 * (0.85 + 0.15 * energy));

      // Main lead
      chLeadA.note(tStart, durTick, noteMidi, vel);

      // Lyrical counter/doubling layer in A', B, C
      if (addLayer || climax) {
        const layerMidi = trackId === "bgm-menu"
          ? noteMidi
          : (trackId === "bgm-shop" ? noteMidi - 12 : (climax && noteMidi < 80 ? noteMidi + 12 : noteMidi));
        const layerVel = Math.round(vel * (climax ? 0.86 : 0.72));
        chLeadB.note(tStart + 8, durTick * 0.96, layerMidi, layerVel);
      }

      // Warm horn/brass reinforcement on strong beats in climax
      if (climax && (st % 4 === 0 || dur >= 2)) {
        chHorn.note(tStart + 4, durTick * 0.9, noteMidi - 12, Math.round(vel * 0.72));
      }
    }

    // 2) Chords: Acoustic guitar/pizzicato arpeggio-strum + Warm strings pad + Piano/Rhodes comping
    for (let b = 0; b < 4; b++) {
      const chord = sec.chordsMidi[b % sec.chordsMidi.length];
      const barStartStep = baseStep + b * 8;
      const barTick0 = stepToTick(barStartStep, cfg.swing);
      const barTickEnd = stepToTick(barStartStep + 8, cfg.swing);

      // Piano/Rhodes sustain pedal refresh every bar
      if (cfg.instruments.leadA.prog <= 7) {
        chLeadA.cc(barTick0, 64, 0);
        chLeadA.cc(barTick0 + 18, 64, 110);
      }

      // Lush warm string/organ pad (whole bar legato)
      if (addLayer || climax || trackId === "bgm-menu" || trackId === "bgm-clutch") {
        const padVel = Math.round((climax ? 68 : 54) * energy);
        chord.forEach((m, ci) => {
          chStrings.note(barTick0 + ci * 12, (barTickEnd - barTick0) * 0.96, m, padVel);
        });
      }

      // Acoustic guitar / Jazz comping / Pizzicato rhythmic texture
      if (trackId === "bgm-menu") {
        // Gentle fingerpicked nylon guitar arpeggio (8th notes)
        for (let s = 0; s < 8; s++) {
          const noteM = chord[s % chord.length] - (s === 0 ? 12 : 0);
          const tk = stepToTick(barStartStep + s, cfg.swing) + Math.round((rand() - 0.5) * 8);
          chGuitar.note(tk, EIGHTH * 1.6, noteM, Math.round((s % 4 === 0 ? 74 : 58) * energy));
        }
      } else if (trackId === "bgm-shop") {
        // Rhodes warm chords on beat 1 & 2& + Jazz guitar syncopated comping
        const hits = [0, 3, 6];
        for (const h of hits) {
          const tk = stepToTick(barStartStep + h, cfg.swing);
          chord.forEach((m, ci) => {
            chHorn.note(tk + ci * 14, EIGHTH * 2.2, m, Math.round(64 * energy));
            if (h === 3 || h === 6) {
              chGuitar.note(tk + ci * 16, EIGHTH * 1.1, m, Math.round(58 * energy));
            }
          });
        }
      } else if (trackId === "bgm-game" || trackId === "bgm-derby") {
        // Crisp acoustic/clean-funk strum on upbeat rhythm
        const hits = trackId === "bgm-derby" ? [0, 2, 3, 5, 6] : [0, 2, 3, 6];
        for (const h of hits) {
          const tk = stepToTick(barStartStep + h, cfg.swing);
          const isAccent = h === 0 || h === 3;
          chord.forEach((m, ci) => {
            chGuitar.note(tk + ci * 12, EIGHTH * (isAccent ? 1.4 : 0.8), m, Math.round((isAccent ? 72 : 56) * energy));
          });
        }
        // Extra warm piano/organ chord punches in B/C
        if (addLayer || climax) {
          const tk0 = stepToTick(barStartStep, cfg.swing);
          const tk4 = stepToTick(barStartStep + 4, cfg.swing);
          chord.forEach((m, ci) => {
            chStrings.note(tk0 + ci * 10, EIGHTH * 3.5, m, Math.round(58 * energy));
            chStrings.note(tk4 + ci * 10, EIGHTH * 3.5, m, Math.round(54 * energy));
          });
        }
      } else if (trackId === "bgm-clutch") {
        // Driving orchestral pizzicato/staccato 8th-note ostinato
        for (let s = 0; s < 8; s++) {
          const tk = stepToTick(barStartStep + s, cfg.swing);
          const m = chord[s % chord.length];
          chGuitar.note(tk, EIGHTH * 0.65, m, Math.round((s % 2 === 0 ? 78 : 62) * energy));
          if (chTimpani && (s === 0 || s === 3 || s === 4 || (climax && s === 6))) {
            const root = chord[0] - 12;
            chTimpani.note(tk, EIGHTH * 1.2, root < 38 ? root + 12 : root, Math.round(84 * energy));
          }
        }
      }
    }

    // 3) Bassline from Gemini's score
    for (const [st, dur, midi, vel01] of sec.bassPattern) {
      if (!midi) continue;
      const tStart = stepToTick(baseStep + st, cfg.swing) + Math.round((rand() - 0.5) * 6);
      const tEnd = stepToTick(baseStep + st + dur, cfg.swing);
      const durTick = Math.max(40, (tEnd - tStart) * 0.92);
      const vel = Math.round((vel01 ?? 0.9) * 98 * (0.88 + 0.12 * energy));
      chBass.note(tStart, durTick, midi, vel);
    }

    // 4) Live acoustic drums + natural fills at every 8-bar boundary & turnaround
    const fillAtEnd = (idx % 2 === 1) || turnaround;
    addDrumsFor4Bars(chDrums, baseBar, cfg.instruments.drumStyle, { energy, climax, fillAtEnd, rand });

    barCursor += 4;
  });

  // Release sustain pedal cleanly at exact loop end
  const totalTicks = cfg.totalBars * 8 * EIGHTH;
  if (cfg.instruments.leadA.prog <= 7) {
    chLeadA.cc(totalTicks - 10, 64, 0);
  }

  const tracks = [chLeadA.evs, chLeadB.evs, chHorn.evs, chGuitar.evs, chStrings.evs, chBass.evs, chDrums.evs];
  if (chTimpani) tracks.push(chTimpani.evs);

  const midiBuf = buildMidiFile(cfg.bpm, tracks);
  const midiPath = path.join(TMP_DIR, `${trackId}.mid`);
  fs.writeFileSync(midiPath, midiBuf);
  const exactLoopSec = (cfg.totalBars * 4 * 60) / cfg.bpm;
  return { midiPath, exactLoopSec };
}

function wrapAroundSeamlessWav(inWav, outWav, exactLoopSec) {
  const buf = fs.readFileSync(inWav);
  // Find 'data' chunk
  let dataOff = 12;
  let dataSize = 0;
  let sr = 44100;
  let channels = 2;
  while (dataOff + 8 <= buf.length) {
    const id = buf.toString("ascii", dataOff, dataOff + 4);
    const sz = buf.readUInt32LE(dataOff + 4);
    if (id === "fmt ") {
      channels = buf.readUInt16LE(dataOff + 10);
      sr = buf.readUInt32LE(dataOff + 12);
    } else if (id === "data") {
      dataOff += 8;
      dataSize = sz;
      break;
    }
    dataOff += 8 + sz + (sz % 2);
  }
  const bytesPerFrame = channels * 2;
  const totalFrames = Math.floor(dataSize / bytesPerFrame);
  const loopFrames = Math.min(totalFrames, Math.round(exactLoopSec * sr));

  const out = Buffer.alloc(44 + loopFrames * bytesPerFrame);
  // Write clean PCM WAV header
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + loopFrames * bytesPerFrame, 4);
  out.write("WAVE", 8);
  out.write("fmt ", 12);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(channels, 22);
  out.writeUInt32LE(sr, 24);
  out.writeUInt32LE(sr * bytesPerFrame, 28);
  out.writeUInt16LE(bytesPerFrame, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(loopFrames * bytesPerFrame, 40);

  // Copy core loop [0, loopFrames) and fold reverb/cymbal tail [loopFrames, totalFrames) onto [0, tailLen)
  const tailFrames = Math.min(loopFrames, totalFrames - loopFrames);
  for (let f = 0; f < loopFrames; f++) {
    for (let c = 0; c < channels; c++) {
      const idx = dataOff + (f * channels + c) * 2;
      let val = buf.readInt16LE(idx);
      if (f < tailFrames) {
        const tailIdx = dataOff + ((loopFrames + f) * channels + c) * 2;
        // Gentle tail decay envelope so foldback blends seamlessly
        const fade = 1 - f / tailFrames;
        val += Math.round(buf.readInt16LE(tailIdx) * fade);
      }
      if (val > 32767) val = 32767;
      if (val < -32768) val = -32768;
      out.writeInt16LE(val, 44 + (f * channels + c) * 2);
    }
  }
  fs.writeFileSync(outWav, out);
}

function runAll() {
  for (const trackId of Object.keys(TRACK_CONFIGS)) {
    const t0 = Date.now();
    const { midiPath, exactLoopSec } = buildMidiForTrack(trackId);
    const rawWav = path.join(TMP_DIR, `${trackId}.raw.wav`);
    const loopWav = path.join(TMP_DIR, `${trackId}.loop.wav`);
    const outOgg = path.join(AUDIO_DIR, `${trackId}.ogg`);

    execFileSync("fluidsynth", [
      "-ni", "-g", "0.62", "-R", "1", "-C", "1", "-r", "44100",
      "-F", rawWav, SF2_PATH, midiPath,
    ], { stdio: "pipe" });

    wrapAroundSeamlessWav(rawWav, loopWav, exactLoopSec);

    const warmEq = "highpass=f=35,equalizer=f=220:t=q:w=1.0:g=1.6,equalizer=f=3500:t=q:w=1.2:g=-1.8,lowpass=f=15000,acompressor=threshold=-16dB:ratio=2.0:attack=22:release=160";
    const p1 = spawnSync("ffmpeg", [
      "-y", "-i", loopWav,
      "-af", `${warmEq},loudnorm=I=-16:TP=-1.5:LRA=9:print_format=json`,
      "-f", "null", "-",
    ], { encoding: "utf8" });

    let ln = "loudnorm=I=-16:TP=-1.5:LRA=9";
    const m = (p1.stderr || "").match(/\{[^{}]*"input_i"[^{}]*\}/s);
    if (m) {
      const st = JSON.parse(m[0]);
      ln = `loudnorm=I=-16:TP=-1.5:LRA=9:measured_I=${st.input_i}:measured_TP=${st.input_tp}:measured_LRA=${st.input_lra}:measured_thresh=${st.input_thresh}:offset=${st.target_offset}:linear=true`;
    }

    const p2 = spawnSync("ffmpeg", [
      "-y", "-i", loopWav,
      "-af", `${warmEq},${ln}`,
      "-ar", "44100", "-ac", "2",
      "-c:a", "libvorbis", "-q:a", "5",
      outOgg,
    ], { encoding: "utf8" });
    if (p2.status !== 0) {
      throw new Error(`ffmpeg failed for ${trackId}: ${p2.stderr}`);
    }
    const kb = (fs.statSync(outOgg).size / 1024).toFixed(1);
    console.log(`[OK] ${trackId}.ogg -> ${exactLoopSec.toFixed(2)}s, ${kb}KB (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }
}

runAll();
