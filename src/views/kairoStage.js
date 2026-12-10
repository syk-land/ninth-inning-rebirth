// 16-bit live field. Cache scenery and poses, cap DPR at 2 and dt at 50 ms,
// pause on visibilitychange, and bound particles and reduced-motion rendering.
import { sfx } from "../assets/audio.js";
import { getClubById } from "../data/teams.js";
import { getStageStadiumAsset } from "../assets/manifest.js";
import { getLocale } from "../i18n/index.js";
import { state } from "../state.js";
import { decodeMainHand } from "../systems/pitches.js";

const NW = 320;
const NH = 152;
const CW = 512;
const CH = 256;
const MAX_SPARKS = 48;
const MAX_RINGS = 6;
const BASE_PATH = 27.43;
const CORNER = BASE_PATH / Math.SQRT2;
const MOUND = 18.44;
const FOUL_ANGLE = Math.PI / 4;
const DIRT_RADIUS = 29;
const WALL_HEIGHT = 3;
const CAMERA_DISTANCE = 43;
const CAMERA_HEIGHT = 29;
const CAMERA_PITCH = 0.54;
const FOCAL_LENGTH = 214;
const HOME_SCREEN_Y = 128;
const SIN_PITCH = Math.sin(CAMERA_PITCH);
const COS_PITCH = Math.cos(CAMERA_PITCH);
const HOME_DEPTH = CAMERA_DISTANCE * COS_PITCH + CAMERA_HEIGHT * SIN_PITCH;
const SCREEN_CENTER_Y = HOME_SCREEN_Y - FOCAL_LENGTH * (CAMERA_HEIGHT * COS_PITCH - CAMERA_DISTANCE * SIN_PITCH) / HOME_DEPTH;

const HOME = [0, 0];
const BASES = [HOME, [CORNER, CORNER], [0, CORNER * 2], [-CORNER, CORNER], HOME];
export const FIELD_POSITIONS = Object.freeze({
  P: Object.freeze([0, MOUND]), C: Object.freeze([0, -3.4]),
  '1B': Object.freeze([17, 23]), '2B': Object.freeze([10.5, 35]),
  SS: Object.freeze([-11.5, 35]), '3B': Object.freeze([-17, 24]),
  LF: Object.freeze([-43, 68]), CF: Object.freeze([0, 84]), RF: Object.freeze([43, 67]),
});
const FIELDERS = ["P", "C", "1B", "2B", "SS", "3B", "LF", "CF", "RF"];

function projectInto(point, x, y, height = 0) {
  const forward = CAMERA_DISTANCE + y;
  const down = CAMERA_HEIGHT - height;
  point.depth = forward * COS_PITCH + down * SIN_PITCH;
  point.scale = FOCAL_LENGTH / point.depth;
  point.x = Math.round(NW / 2 + x * point.scale);
  point.y = Math.round(SCREEN_CENTER_Y + (down * COS_PITCH - forward * SIN_PITCH) * point.scale);
  return point;
}

// Metres from home, with positive x towards first base and positive y towards center field.
// All parks share the same broadcast camera and dimensions.
export function projectField(xMeters, yMeters) {
  const { x, y, scale } = projectInto({}, xMeters, yMeters);
  return { x, y, scale };
}

function fenceRadius(angle) {
  return 98 + 22 * Math.max(0, Math.cos(2 * angle));
}

export function getFieldFencePoint(angle) {
  const radius = fenceRadius(angle);
  return [Math.sin(angle) * radius, Math.cos(angle) * radius];
}

const BACKDROP_BY_STADIUM = {
  "hs_dirt_day.webp": "hs_day",
  "hs_final_sunset.webp": "hs_final_sunset",
  "kbo_futures_provincial.webp": "futures_day",
  "kbo_night_packed.webp": "kbo_night",
  "kbo_indoor_dome.webp": "dome",
  "milb_wooden_park.webp": "milb_wood",
  "mlb_mega_stadium.webp": "mlb_mega",
  "sangmu_military_field.webp": "military_day",
};

export function getStageBackdropTheme(stage, stadiumType, mode = "game") {
  if (mode === "practice" || mode === "rest") return "practice";
  return BACKDROP_BY_STADIUM[getStageStadiumAsset(stage, stadiumType, mode === "final").split("/").pop()];
}

const DAY = {
  sky: ["#518abe", "#95cacf", "#d8e3b3"], tiers: 1, seats: "#465f63",
  rail: "#c9bba3", hills: "#487e61", grass: ["#52a752", "#47994b"],
};
const NIGHT = {
  sky: ["#141c3b", "#23365b", "#576783"], tiers: 2, seats: "#293958",
  rail: "#7b8a9c", hills: "#273856", grass: ["#428d53", "#387e4a"],
};
const THEMES = {
  hs_day: { ...DAY, dirt: true },
  hs_final_sunset: {
    ...DAY, dirt: true, sky: ["#584e85", "#c57883", "#f9bc84"], hills: "#62516a",
    seats: "#5d5366", grass: ["#65924a", "#567f42"],
  },
  futures_day: { ...DAY, tiers: 2, seats: "#47687c" },
  kbo_night: NIGHT,
  dome: { ...NIGHT, sky: ["#444d60", "#747b86", "#a5aba9"], roof: true, seats: "#42485c" },
  milb_wood: { ...DAY, seats: "#624e43", rail: "#d2a67b", hills: "#536b53" },
  mlb_mega: { ...NIGHT, tiers: 3, seats: "#4b4962", sky: ["#373969", "#7b677e", "#d49680"] },
  military_day: { ...DAY, seats: "#545c41", hills: "#637e48", grass: ["#679b50", "#568e49"] },
  practice: { ...DAY, tiers: 0, grass: ["#61a958", "#539d4f"] },
};
const CLUB_DEFAULT = { primary: "#1e6bd6", secondary: "#0f172a", accent: "#f5b942" };
const OPP_DEFAULT = { primary: "#ce4449", secondary: "#3a2338", accent: "#f9d197" };
const AWAY_GREY = { primary: "#c1c9d1", secondary: "#263653", accent: "#f6f1e6", cap: "#263653" };
const AWAY_BLUE = { ...AWAY_GREY, primary: "#31567d" };
const COACH = { primary: "#607e68", secondary: "#354b46", accent: "#ead4a3" };
const UMPIRE = { primary: "#68717b", secondary: "#424b56", accent: "#c2cbd0" };
const STAT_ABBR = {
  contact: "CON", power: "PWR", speed: "SPD", eye: "EYE", defense: "DEF", mental: "MNT",
  velocity: "VEL", control: "CTRL", breaking: "BRK", stamina: "STA",
};

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function rect(ctx, color, x, y, width, height) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}

// Scan-convert the large polygons into solid pixel runs to keep their edges crisp.
function polygon(ctx, color, points) {
  const min = Math.max(0, Math.floor(Math.min(...points.map(p => p[1]))));
  const max = Math.min(ctx.canvas.height, Math.ceil(Math.max(...points.map(p => p[1]))));
  const edges = [];
  ctx.fillStyle = color;
  for (let y = min; y < max; y++) {
    const scan = y + 0.5;
    edges.length = 0;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [x1, y1] = points[j];
      const [x2, y2] = points[i];
      if ((y1 > scan) !== (y2 > scan)) edges.push(x1 + (scan - y1) * (x2 - x1) / (y2 - y1));
    }
    edges.sort((a, b) => a - b);
    for (let i = 0; i < edges.length; i += 2) {
      const left = Math.round(edges[i]);
      ctx.fillRect(left, y, Math.round(edges[i + 1]) - left, 1);
    }
  }
}

function plotLine(ctx, color, x, y, x2, y2, size = 1) {
  const dx = Math.abs(x2 - x);
  const dy = -Math.abs(y2 - y);
  const sx = Math.sign(x2 - x);
  const sy = Math.sign(y2 - y);
  let error = dx + dy;
  ctx.fillStyle = color;
  while (true) {
    ctx.fillRect(x, y, size, size);
    if (x === x2 && y === y2) break;
    const step = 2 * error;
    if (step >= dy) { error += dy; x += sx; }
    if (step <= dx) { error += dx; y += sy; }
  }
}

function screenPoint(x, y, height = 0) {
  const p = projectInto({}, x, y, height);
  return [p.x, p.y];
}

function surface(ctx, color, points, height = 0) {
  polygon(ctx, color, points.map(([x, y]) => screenPoint(x, y, height)));
}

function fieldLine(ctx, color, a, b, size = 1) {
  plotLine(ctx, color, ...screenPoint(...a), ...screenPoint(...b), size);
}

function circleOnField(ctx, color, x, y, radius, height = 0) {
  const points = Array.from({ length: 24 }, (_, i) => {
    const angle = i * Math.PI / 12;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  });
  surface(ctx, color, points, height);
}

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function drawTower(ctx, x, y, dusk) {
  rect(ctx, "#526674", x - 1, y + 5, 3, 41);
  rect(ctx, "#9aa9a8", x - 1, y + 7, 1, 36);
  plotLine(ctx, "#526674", x - 8, y + 6, x, y + 12);
  plotLine(ctx, "#526674", x + 9, y + 6, x, y + 12);
  if (dusk) rect(ctx, "#fff2bd40", x - 13, y - 2, 27, 11);
  rect(ctx, "#3c4e62", x - 10, y, 21, 7);
  for (let i = -8; i <= 7; i += 4) {
    rect(ctx, dusk ? "#fff5ca" : "#e2e3da", x + i, y + 1, 3, 2);
    rect(ctx, "#abb9b2", x + i, y + 4, 3, 1);
  }
}

function drawBackdrop(ctx, theme, colors) {
  const config = THEMES[theme];
  const proceduralScan = ctx.createLinearGradient(0, 0, 0, 54);
  config.sky.forEach((color, i) => proceduralScan.addColorStop(i / 2, color));
  rect(ctx, proceduralScan, 0, 0, NW, NH);
  if (config.roof) {
    for (let x = -40; x < NW; x += 38) {
      plotLine(ctx, "#394253", x, 0, x + 41, 24, 2);
      plotLine(ctx, "#9ca4a7", x + 10, 0, x + 51, 24);
    }
    rect(ctx, "#4b5362", 0, 14, NW, 3);
    for (let x = 7; x < NW; x += 27) rect(ctx, "#e8e7d4", x, 16, 12, 2);
  } else {
    const rand = seededRandom(35);
    const dusk = (config.tiers > 1 && theme !== "futures_day") || theme === "hs_final_sunset";
    for (let x = 0; x < NW; x += 8) {
      const y = 15 + Math.floor(rand() * 12);
      if (!dusk && rand() > 0.78) {
        rect(ctx, "#ededd2", x - 4, y - 13, 17, 2);
        rect(ctx, "#e3e8d0", x - 1, y - 15, 10, 2);
      }
      rect(ctx, config.hills, x, y, 8, 50);
      if (!config.tiers) {
        const top = y - 3 - Math.floor(rand() * 5);
        rect(ctx, "#326b4f", x + 2, top, 3, 3);
        rect(ctx, "#326b4f", x + 1, top + 3, 5, 4);
        rect(ctx, "#326b4f", x, top + 7, 7, 5);
        rect(ctx, "#385c49", x + 3, top + 12, 2, 4);
        rect(ctx, "#639163", x + 2, top + 3, 1, 4);
      }
    }
    if (config.tiers) {
      drawTower(ctx, 48, 4, dusk);
      drawTower(ctx, 272, 3, dusk);
    } else {
      rect(ctx, "#8baa88", 0, 35, NW, 1);
      for (let x = 6; x < NW; x += 13) rect(ctx, "#a2b99a", x, 33, 1, 10);
    }
  }

  const rand = seededRandom(101);
  const crowd = ["#c1b5a9", "#757e89", "#b87b67", "#6684a4", colors.accent, "#d7cec0"];
  for (let tier = 0; tier < config.tiers; tier++) {
    for (let section = 0; section < 10; section++) {
      const left = section * 32;
      const y = 18 + Math.floor(Math.abs(section - 4.5)) * 4 + tier * 7 - (config.tiers - 1) * 5;
      if (config.tiers === 1 && (section === 4 || section === 5)) continue;
      rect(ctx, config.seats, left, y, 31, 12);
      rect(ctx, config.rail, left, y, 31, 1);
      for (let row = 2; row <= 8; row += 3) {
        rect(ctx, "#151e3138", left, y + row + 1, 31, 1);
        for (let dx = 1; dx < 30; dx += 2) {
          if (rand() > 0.2) rect(ctx, crowd[Math.floor(rand() * crowd.length)], left + dx, y + row, rand() > 0.75 ? 2 : 1, 1);
        }
      }
      rect(ctx, "#1b263e", left, y + 10, 32, 2);
    }
  }
  if (config.tiers) {
    const y = config.tiers === 1 ? 13 : 9;
    rect(ctx, "#223944", 143, y, 34, 15);
    rect(ctx, config.rail, 143, y, 34, 1);
    rect(ctx, "#101e2a", 146, y + 3, 28, 9);
    rect(ctx, colors.accent, 149, y + 5, 7, 2);
    rect(ctx, "#cfddc4", 159, y + 5, 5, 2);
    rect(ctx, "#879ea8", 167, y + 5, 4, 2);
    rect(ctx, "#658084", 149, y + 9, 22, 1);
  }
}

function fenceOutline(inset = 0, height = 0) {
  const points = [];
  for (let i = -36; i <= 36; i++) {
    const angle = i * Math.PI / 144;
    const radius = fenceRadius(angle) - inset;
    points.push(screenPoint(Math.sin(angle) * radius, Math.cos(angle) * radius, height));
  }
  // Side walls continue outside the foul poles, beyond the edges of the viewport.
  points.unshift([-60, points[0][1] + 18]);
  points.push([NW + 60, points.at(-1)[1] + 18]);
  return points;
}

function drawField(ctx, theme, colors) {
  ctx.clearRect(0, 0, NW, NH);
  const config = THEMES[theme];
  const wallBase = fenceOutline();
  const wallTop = fenceOutline(0, WALL_HEIGHT);
  const trackEdge = fenceOutline(5);
  const park = [...wallBase, [NW + 60, NH], [-60, NH]];
  polygon(ctx, config.grass[0], park);
  for (let metres = -5; metres < 119; metres += 15) {
    const top = projectField(0, metres + 7.5).y;
    const bottom = projectField(0, metres).y;
    // Each mowing band is a constant-depth strip cut against the outfield boundary.
    const strip = wallBase.map(([x, y]) => [x, Math.min(Math.max(y, top), bottom)]);
    polygon(ctx, config.grass[1], [...strip, [NW + 60, bottom], [-60, bottom]]);
  }

  const rand = seededRandom(421);
  for (let i = 0; i < 300; i++) {
    const x = Math.floor(rand() * NW);
    const y = 52 + Math.floor(rand() * (NH - 52));
    rect(ctx, i % 4 ? "#173d281f" : "#d9eeb02b", x, y, y > 85 ? 2 : 1, 1);
  }
  polygon(ctx, "#ac754c", [...wallBase, ...trackEdge.reverse()]);
  const trace = fenceOutline(3.8);
  for (let i = 1; i < trace.length; i++) plotLine(ctx, "#c58e5d", ...trace[i - 1], ...trace[i]);

  const dirt = config.dirt ? "#cc8e56" : "#bd8653";
  const skin = [[-2.5, -3], [2.5, -3], [3, 0], [27, 25]];
  const arcEnd = 1.31;
  for (let i = 0; i <= 32; i++) {
    const angle = arcEnd - 2 * arcEnd * i / 32;
    skin.push([DIRT_RADIUS * Math.sin(angle), MOUND + DIRT_RADIUS * Math.cos(angle)]);
  }
  skin.push([-27, 25], [-3, 0]);
  surface(ctx, dirt, skin);
  if (!config.dirt) surface(ctx, config.grass[0], [[0, 5], [15.6, 19.4], [0, 35], [-15.6, 19.4]]);
  for (let i = 0; i < 170; i++) {
    const x = (rand() - 0.5) * 59;
    const y = rand() * 48;
    const outsideGrass = Math.abs(x) > Math.min(y - 5, 35 - y) + 0.5;
    if (Math.abs(x) < y + 0.8 && Math.hypot(x, y - MOUND) < 28 && (config.dirt || outsideGrass)) {
      const p = projectField(x, y);
      rect(ctx, i % 3 ? "#70462f20" : "#ffe3aa37", p.x, p.y, 1, 1);
    }
  }
  circleOnField(ctx, "#955f3e", 0, MOUND, 3.35);
  circleOnField(ctx, "#e0a569", 0, MOUND, 3.05);
  circleOnField(ctx, "#bc8356", 0, -1.4, 5.15);
  circleOnField(ctx, "#d49a62", 0, -1.4, 4.9);
  surface(ctx, "#fff6df", [[-0.45, MOUND - 0.14], [0.45, MOUND - 0.14], [0.45, MOUND + 0.26], [-0.45, MOUND + 0.26]], 0.23);

  const chalk = "#f6e8c8";
  for (const side of [-1, 1]) {
    const foulPole = getFieldFencePoint(side * FOUL_ANGLE);
    fieldLine(ctx, chalk, [side * 0.45, 0.35], foulPole);
    const near = [-1.28 * side, -0.97];
    const far = [-1.28 * side, 1.25];
    const outerNear = [-2.64 * side, -0.97];
    const outerFar = [-2.64 * side, 1.25];
    fieldLine(ctx, chalk, near, far);
    fieldLine(ctx, chalk, far, outerFar);
    fieldLine(ctx, chalk, outerFar, outerNear);
    fieldLine(ctx, chalk, outerNear, near);
  }
  surface(ctx, "#fffdf1", [[-0.48, 0.55], [0.48, 0.55], [0.48, 0.05], [0, -0.5], [-0.48, 0.05]]);
  for (let i = 1; i <= 3; i++) {
    const [x, y] = BASES[i];
    surface(ctx, "#8c6651", [[x, y + 0.82], [x + 0.89, y], [x, y - 1.24], [x - 0.89, y]]);
    surface(ctx, "#fffdf1", [[x, y + 0.86], [x + 0.86, y], [x, y - 0.86], [x - 0.86, y]]);
  }
  if (theme === "practice") {
    circleOnField(ctx, "#a97651", -35, 35, 2.4);
    circleOnField(ctx, "#bb8b5c", -35, 35, 2.1);
    fieldLine(ctx, chalk, [-35.6, 35], [-34.4, 35]);
    fieldLine(ctx, chalk, [-35.6, 16.5], [-34.4, 16.5]);
  }

  polygon(ctx, colors.secondary, [...wallTop, ...[...wallBase].reverse()]);
  const paddedWall = fenceOutline(0, WALL_HEIGHT * 0.68);
  polygon(ctx, colors.primary, [...paddedWall, ...wallBase.map(([x, y]) => [x, y - 1]).reverse()]);
  for (let i = 1; i < wallTop.length; i++) {
    plotLine(ctx, colors.accent, ...wallTop[i - 1], ...wallTop[i]);
    if (i % 4 === 0) plotLine(ctx, "#191f3440", wallTop[i][0], wallTop[i][1] + 1, wallBase[i][0], wallBase[i][1] - 1);
  }
  for (const side of [-1, 1]) {
    const [x, y] = getFieldFencePoint(side * FOUL_ANGLE);
    plotLine(ctx, "#f5c95e", ...screenPoint(x, y, WALL_HEIGHT), ...screenPoint(x, y, 11), 2);
  }
  ctx.font = "bold 6px monospace";
  ctx.textAlign = "center";
  for (const angle of [-FOUL_ANGLE, 0, FOUL_ANGLE]) {
    const [x, y] = getFieldFencePoint(angle);
    const p = screenPoint(x, y, WALL_HEIGHT * 0.4);
    rect(ctx, colors.secondary, p[0] - 8, p[1] - 5, 16, 7);
    ctx.fillStyle = "#fff3c4";
    ctx.fillText(`${Math.round(fenceRadius(angle))}`, p[0], p[1] + 1);
  }
}

// Optional scenery is fetched in a worker so a missing decorative file is a quiet fallback.
const backdropCache = new Map();
// Themes that ship an optional painted backdrop in assets/img/backdrops/<theme>.webp.
// Empty until such images are added; other themes use the procedural backdrop without a network request.
const BACKDROP_IMAGE_THEMES = new Set();

function loadBackdrop(theme) {
  if (backdropCache.has(theme)) return backdropCache.get(theme);
  const entry = { image: null, listeners: [] };
  backdropCache.set(theme, entry);
  if (!BACKDROP_IMAGE_THEMES.has(theme)) {
    entry.listeners = null;
    return entry;
  }
  const finish = (image) => {
    entry.image = image;
    for (const listener of entry.listeners) listener();
    entry.listeners = null;
  };
  const src = `assets/img/backdrops/${theme}.webp`;
  if (typeof Worker === "undefined" || typeof createImageBitmap === "undefined") {
    const img = new Image();
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
    return entry;
  }
  const script = new Blob([`
    onmessage = async ({ data }) => {
      try {
        const response = await fetch(data);
        if (response.ok) {
          const bitmap = await createImageBitmap(await response.blob());
          postMessage(bitmap, [bitmap]);
          return;
        }
      } catch {}
      postMessage(null);
    };
  `], { type: "text/javascript" });
  const url = URL.createObjectURL(script);
  try {
    const worker = new Worker(url);
    const done = (image) => {
      worker.terminate();
      URL.revokeObjectURL(url);
      finish(image);
    };
    worker.onmessage = (event) => done(event.data);
    worker.onerror = (event) => { event.preventDefault(); done(null); };
    worker.postMessage(new URL(src, document.baseURI).href);
  } catch {
    URL.revokeObjectURL(url);
    queueMicrotask(() => finish(null));
  }
  return entry;
}

function drawBackdropImage(ctx, image) {
  const horizon = fenceOutline(0, WALL_HEIGHT);
  const height = Math.min(NH, Math.max(...horizon.map(p => p[1])));
  const scale = Math.max(NW / image.width, height / image.height);
  const width = Math.round(image.width * scale);
  const drawnHeight = Math.round(image.height * scale);
  ctx.drawImage(image, Math.round((NW - width) / 2), height - drawnHeight, width, drawnHeight);
}

const SPRITE_W = 32;
const SPRITE_H = 29;
const SPRITE_X = 15;
const SPRITE_FLOOR = 27;
const MAX_SPRITE_SCALE = 0.8;
const OUTLINE = "#202635";
const PANTS = "#ece7d6";
const PANTS_SHADE = "#b7b9b0";
const MITT = "#aa6539";
const SKINS = [["#edb47f", "#b97a57"], ["#d49364", "#a4674e"], ["#a96e4f", "#7b4c42"], ["#f1c29d", "#be8968"]];
const BAT_COLORS = [["#663b2b", "#dda467"], ["#546377", "#dee9ec"], ["#8c552c", "#ffe177"], ["#30677e", "#85f4fc"]];

// Each pose defines the torso offset, cleats, glove and throwing hand, with optional bat tip.
const POSES = [
  { body: [0, 0], feet: [-3, 0, 3, 0], glove: [5, -8], hand: [-5, -9] },
  { body: [0, 2], feet: [-4, 0, 4, 0], glove: [5, -6], hand: [-5, -7] },
  { body: [1, 0], feet: [-5, -2, 4, 0], glove: [5, -10], hand: [-5, -8] },
  { body: [1, -1], feet: [-1, -2, 1, -1], glove: [6, -8], hand: [-3, -12] },
  { body: [1, 0], feet: [4, -1, -5, 0], glove: [5, -12], hand: [-5, -8] },
  { body: [1, -1], feet: [2, -1, -2, -2], glove: [4, -10], hand: [-5, -12] },
  { body: [0, 0], feet: [0, -6, 1, 0], glove: [3, -16], hand: [-3, -16] },
  { body: [-1, -1], feet: [1, -5, 0, 0], glove: [5, -13], hand: [-7, -19] },
  { body: [2, 2], feet: [-5, 0, 6, 0], glove: [-5, -8], hand: [9, -12] },
  { body: [1, 2], feet: [-5, -3, 4, 0], glove: [-4, -7], hand: [7, -8] },
  { body: [0, 1], feet: [-4, 0, 3, 0], hands: [-3, -12], bat: [-7, -24] },
  { body: [-1, 1], feet: [-4, 0, 3, -1], hands: [-5, -12], bat: [-12, -20] },
  { body: [1, 1], feet: [-4, -1, 4, 0], hands: [5, -12], bat: [13, -11] },
  { body: [2, 1], feet: [-4, -2, 4, 0], hands: [6, -14], bat: [10, -22] },
  { body: [0, 0], feet: [-3, 0, 4, 0], glove: [7, -21], hand: [-6, -9] },
  { body: [0, 1], feet: [-3, 0, 4, 0], glove: [6, -14], hand: [-6, -8] },
  { body: [-1, 1], feet: [-4, 0, 4, 0], glove: [4, -12], hand: [-7, -21] },
  { body: [2, 2], feet: [-4, 0, 5, 0], glove: [-4, -10], hand: [9, -13] },
  { body: [0, 0], feet: [-4, 0, 4, 0], hand: [-7, -20], bare: [6, -22] },
  { body: [2, 2], feet: [-4, 0, 4, 0], hand: [-5, -17], bare: [8, -14] },
  { body: [0, 3], feet: [-5, 0, 5, 0], glove: [5, -5], hand: [-5, -6] },
];
const READY = 0;
const RUN = 2;
const PITCH = 6;
const SWING = 10;
const CATCH = 14;
const THROW = 16;
const STRETCH = 18;
const CROUCH = 20;

function paintSprite(ctx, pose, colors, [skin, skinShade], batTier, role) {
  const [bx, by] = pose.body;
  const stamp = (color, x, y, w, h) => rect(ctx, color, x, y, w, h);
  const limb = (color, x, y, x2, y2, width) => plotLine(ctx, color, x, y, x2, y2, width);
  const pants = role === "umpire" ? "#9ba1a4" : PANTS;
  const pantsShade = role === "umpire" ? "#747e87" : PANTS_SHADE;

  for (let i = 2; i >= 0; i -= 2) {
    const foot = pose.feet[i];
    const lift = pose.feet[i + 1];
    limb(OUTLINE, bx + i * 2 - 3, -8 + by, foot - 1, -3 + lift, 4);
    limb(i ? pantsShade : pants, bx + i * 2 - 2, -7 + by, foot, -3 + lift, 2);
    stamp(OUTLINE, foot - 1, -2 + lift, 5, 2);
    stamp(colors.secondary, foot, -2 + lift, 3, 1);
  }

  const glove = pose.glove ?? pose.hands ?? pose.bare;
  const hand = pose.hands ?? pose.hand;
  limb(OUTLINE, bx + 2, by - 14, glove[0] - 1, glove[1], 3);
  limb(colors.secondary, bx + 2, by - 14, glove[0], glove[1], 2);
  // Two atlas pixels keep a dark edge after the jersey is downsampled.
  stamp(OUTLINE, bx - 5, by - 15, 11, 10);
  stamp(colors.primary, bx - 3, by - 13, 7, 6);
  stamp(colors.secondary, bx - 3, by - 8, 7, 2);
  stamp(colors.accent, bx + 1, by - 12, 2, 2);
  stamp(colors.secondary, bx - 3, by - 13, 1, 5);

  stamp(OUTLINE, bx - 4, by - 20, 9, 7);
  stamp(skinShade, bx - 3, by - 18, 7, 5);
  stamp(skin, bx - 2, by - 18, 6, 4);
  stamp(OUTLINE, bx + 2, by - 17, 1, 1);
  stamp(OUTLINE, bx - 4, by - 21, 9, 3);
  stamp(colors.cap ?? colors.primary, bx - 3, by - 21, 7, 2);
  stamp(colors.secondary, bx - 3, by - 19, 9, 1);
  stamp(colors.accent, bx + 1, by - 21, 1, 1);

  if (role === "catcher" || role === "umpire") {
    stamp(colors.secondary, bx - 2, by - 13, 5, 5);
    stamp(colors.primary, bx - 1, by - 13, 3, 4);
    stamp(OUTLINE, bx - 1, by - 18, 6, 5);
    stamp(skin, bx, by - 18, 4, 2);
    stamp(colors.accent, bx, by - 16, 5, 2);
  }
  if (pose.glove && role !== "runner" && role !== "umpire") {
    stamp(OUTLINE, glove[0] - 1, glove[1] - 1, 4, 4);
    stamp(MITT, glove[0], glove[1] - 1, 3, 3);
    stamp("#d39154", glove[0], glove[1] - 1, 1, 2);
  } else if (!pose.hands) {
    stamp(skin, glove[0], glove[1], 2, 2);
  }
  limb(OUTLINE, bx - 4, by - 13, hand[0] - 1, hand[1], 3);
  limb(colors.primary, bx - 3, by - 13, hand[0], hand[1], 2);
  if (pose.bat) {
    const [edge, core] = BAT_COLORS[batTier];
    limb(edge, hand[0], hand[1], pose.bat[0], pose.bat[1], 3);
    limb(core, hand[0] + 1, hand[1], pose.bat[0] + 1, pose.bat[1], 1);
  }
  stamp(skin, hand[0], hand[1], 2, 2);
}

function makeSpriteSheet(colors, skin, tier, role) {
  const standing = role === "runner" || role === "umpire";
  const first = role === "batter" ? SWING : standing ? READY : 0;
  const last = role === "batter" ? CATCH : standing ? PITCH : POSES.length;
  const atlas = makeCanvas(SPRITE_W * (last - first), SPRITE_H * 2);
  const ctx = atlas.getContext("2d");
  for (let pose = first; pose < last; pose++) {
    for (let facing = 0; facing < 2; facing++) {
      ctx.setTransform(facing ? -1 : 1, 0, 0, 1,
        (pose - first) * SPRITE_W + SPRITE_X + facing, SPRITE_FLOOR + facing * SPRITE_H);
      paintSprite(ctx, POSES[pose], colors, skin, tier, role);
    }
  }
  return { atlas, first, scale: role === "catcher" ? 0.8 : 1 };
}

function createActor() {
  return { x: 0, y: 0, face: 1, pose: READY, sheet: null, point: {}, visible: false, player: false };
}

const PITCH_RELEASE = 0.69;
const CONTACT = 1.17;
const GROUND = "ground";
const FLY = "fly";
const STRIKE = "strike";
const BALL = "ball";
const FOUL = "foul";
const SINGLE = "single";
const DOUBLE = "double";
const HOMER = "homer";
const OUTCOMES = [STRIKE, BALL, FOUL, GROUND, FLY, SINGLE, DOUBLE, HOMER];
const PRACTICE_PITCHER = [-35, 35];
const PRACTICE_CATCHER = [-35, 16];
const PRACTICE_COACH = [0, 15.8];
const REST_SPOT = [-28, 15];
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const lerp = (a, b, p) => a + (b - a) * p;

function chooseOutcome(st) {
  const battingHot = st.hotStreak && !st.isPitcher;
  const kBonus = st.isPitcher ? Math.min(27, st.weekKs * 2.5 + (st.hotStreak ? 6 : 0)) : 0;
  const weights = [24 + kBonus, 13, 12, 16, 12, battingHot ? 23 : 13, battingHot ? 11 : 6, battingHot ? 7 : 3];
  let roll = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i];
    if (roll < 0) return OUTCOMES[i];
  }
  return STRIKE;
}

function chooseFielders(play, start, end) {
  let closest = Infinity;
  let backup = Infinity;
  for (let i = start; i < end; i++) {
    const [x, y] = FIELD_POSITIONS[FIELDERS[i]];
    const distance = (play.targetX - x) ** 2 + (play.targetY - y) ** 2;
    if (distance < closest) {
      backup = closest;
      play.backup = play.fielder;
      closest = distance;
      play.fielder = i;
    } else if (distance < backup) {
      backup = distance;
      play.backup = i;
    }
  }
}

function beginPlay(st) {
  const play = st.play;
  const game = st.mode === "game";
  const type = game ? chooseOutcome(st) : st.trainFocus === "pit" ? STRIKE : FLY;
  play.time = 0;
  play.type = type;
  play.called = false;
  play.madeContact = false;
  play.fielder = -1;
  play.backup = -1;
  play.targetX = 0;
  play.targetY = 0;
  play.arc = 0;
  play.flight = 0;
  play.advance = type === SINGLE ? 1 : type === DOUBLE ? 2 : type === HOMER ? 4 : 0;
  play.walk = game && type === BALL && st.balls === 3;
  play.strikeout = game && type === STRIKE && st.strikes === 2;
  const angle = (Math.random() - 0.5) * 1.24;
  if (type === GROUND) {
    play.targetY = 24 + Math.random() * 10;
    play.targetX = play.targetY * Math.tan(angle * 1.23);
    play.flight = 0.82;
    play.arc = 0.7;
    chooseFielders(play, 2, 6);
  } else if (type === FOUL) {
    play.targetX = (Math.random() > 0.5 ? 1 : -1) * (32 + Math.random() * 19);
    play.targetY = 15 + Math.random() * 10;
    play.flight = 0.83;
    play.arc = 8;
  } else if (type === FLY || play.advance > 0) {
    const distance = type === HOMER ? fenceRadius(angle) + 22 :
      type === DOUBLE ? 91 + Math.random() * 9 : 58 + Math.random() * 21;
    play.targetX = distance * Math.sin(angle);
    play.targetY = distance * Math.cos(angle);
    play.flight = type === SINGLE ? 1.08 : type === HOMER ? 1.69 : 1.45;
    play.arc = type === SINGLE ? 6 : type === DOUBLE ? 10 : type === HOMER ? 30 : 16;
    if (type !== HOMER) chooseFielders(play, 6, 9);
  }
  play.landing = CONTACT + play.flight;
  play.throwStart = play.landing + 0.23;
  play.callAt = type === GROUND ? play.throwStart + 0.56 : play.landing;
  const runTime = play.advance === 4 ? 4.5 : play.advance === 2 ? 2.48 : 1.52;
  play.runTime = runTime;
  const runnersMove = play.advance || play.walk;
  play.end = Math.max(play.callAt + 0.86, CONTACT + (runnersMove ? runTime + 0.55 : 0));
}

function finishPlay(st) {
  const { type, advance, walk, strikeout } = st.play;
  if (st.mode !== "game") return;
  if (type === STRIKE && !strikeout || type === FOUL && st.strikes < 2) st.strikes++;
  if (type === BALL && !walk) st.balls++;
  if (advance || walk || strikeout || type === GROUND || type === FLY) {
    st.strikes = 0;
    st.balls = 0;
  }
  if (advance) st.occupied = ((st.occupied | 1) << advance) & 0b1110;
  if (walk) {
    if ((st.occupied & 0b0110) === 0b0110) st.occupied |= 0b1000;
    if (st.occupied & 0b0010) st.occupied |= 0b0100;
    st.occupied |= 0b0010;
  }
  if (strikeout || type === GROUND || type === FLY) {
    if (++st.outs === 3) {
      st.outs = 0;
      st.occupied = 0;
    }
  }
}

function actorAt(actor, position, sheet, face = 1, pose = READY) {
  actor.x = position[0];
  actor.y = position[1];
  actor.sheet = sheet;
  actor.face = face;
  actor.pose = pose;
  actor.visible = true;
}

function runBases(actor, distance, time, trot) {
  const leg = Math.min(3, Math.floor(distance));
  const start = BASES[leg];
  const next = BASES[leg + 1];
  const progress = distance - leg;
  actor.x = lerp(start[0], next[0], progress);
  actor.y = lerp(start[1], next[1], progress);
  actor.face = next[0] < start[0] ? -1 : 1;
  actor.pose = RUN + (Math.floor(time * (trot ? 11 : 15)) % 4);
}

function pitcherPose(time) {
  if (time < 0.18 || time > CONTACT) return READY;
  if (time < 0.44) return PITCH;
  if (time < PITCH_RELEASE) return PITCH + 1;
  return time < 0.84 ? PITCH + 2 : PITCH + 3;
}

function moveFielder(actor, play, primary) {
  const time = play.time;
  if (time < CONTACT + 0.09) return;
  const move = clamp01((time - CONTACT - 0.09) / (play.flight - 0.09));
  const end = primary ? 1 : 0.54;
  actor.face = play.targetX < actor.x ? -1 : 1;
  actor.x = lerp(actor.x, play.targetX, move * end);
  actor.y = lerp(actor.y, play.targetY, move * end);
  actor.pose = move < 1 ? RUN + Math.floor(time * 15) % 4 : READY;
  if (!primary) return;
  if (play.type === GROUND) {
    if (time >= play.landing - 0.08) actor.pose = CROUCH;
    if (time >= play.landing + 0.09) {
      actor.pose = time < play.throwStart ? THROW : time < play.throwStart + 0.18 ? THROW + 1 : READY;
      actor.face = BASES[1][0] < actor.x ? -1 : 1;
    }
  } else if (time >= play.landing - 0.2 && time < play.landing + 0.37) {
    actor.pose = time < play.landing + 0.1 && play.type === FLY ? CATCH : CATCH + 1;
  }
}

const BATTER_ID = 9;
const UMPIRE_ID = 10;
const UMPIRE_SPOT = [2.6, -5.3];
const JOG_SECONDS = 5.4;
const PITCH_ZONE = [0, 0.32];
const CONTACT_COLORS = ["#ffe482", "#fff6d4"];
const HOMER_COLORS = ["#ffe259", "#ff784a", "#fff6d4"];
const K_COLORS = ["#ff786e", "#ffdc86", "#ffffff"];

function stageActors(st) {
  const { actors, play, sheets } = st;
  const game = st.mode === "game";
  const time = st.reduced ? 0 : play.time;
  const runFrame = RUN + Math.floor(time * 14) % 4;
  const idle = time % 1.4 > 1.08 ? READY + 1 : READY;
  for (const actor of actors) {
    actor.visible = false;
    actor.player = false;
  }
  if (st.mode === "rest" || (!game && st.trainFocus === "rest")) {
    const actor = actors[0];
    actorAt(actor, REST_SPOT, sheets.playerField, 1, STRETCH + Math.floor(time * 1.2) % 2);
    if (st.mode === "practice") {
      const cycle = time % JOG_SECONDS / JOG_SECONDS;
      const travel = clamp01((cycle - 0.25) / 0.62);
      const returning = time >= JOG_SECONDS;
      const angle = lerp(-0.37, 0.2, returning ? 1 - travel : travel);
      const radius = fenceRadius(angle) - 3.5;
      actor.x = radius * Math.sin(angle);
      actor.y = radius * Math.cos(angle);
      actor.face = returning ? -1 : 1;
      if (travel > 0 && travel < 1) actor.pose = runFrame;
    }
    actor.player = true;
    st.playerActor = actor;
    return;
  }

  const bullpen = !game && st.trainFocus === "pit";
  const playerPitches = game ? st.isPitcher : bullpen;
  const throwing = playerPitches ? st.throwSide : 1;
  const receiver = actors[1];
  const pitcher = actors[0];
  actorAt(pitcher, bullpen ? PRACTICE_PITCHER : game ? FIELD_POSITIONS.P : PRACTICE_COACH,
    playerPitches ? sheets.playerField : game ? sheets.field : sheets.coach, throwing, pitcherPose(time));
  if (game || bullpen) {
    actorAt(receiver, bullpen ? PRACTICE_CATCHER : FIELD_POSITIONS.C, sheets.catcher, -1,
      time > CONTACT - 0.16 && time < CONTACT + 0.25 && play.flight === 0 ? CATCH + 1 : CROUCH);
  }
  if (game) {
    const umpire = actors[UMPIRE_ID];
    actorAt(umpire, UMPIRE_SPOT, sheets.umpire, -st.batSide, READY + 1);
    umpire.x *= st.batSide;
  }
  for (let i = game ? 2 : 6; i < 9; i++) {
    const actor = actors[i];
    const position = FIELD_POSITIONS[FIELDERS[i]];
    actorAt(actor, position, sheets.field, position[0] > 0 ? -1 : 1, idle);
    if (i === play.fielder || i === play.backup) moveFielder(actor, play, i === play.fielder);
  }
  if (game && play.type === GROUND && play.fielder !== 2) {
    const first = actors[2];
    const cover = clamp01((time - CONTACT) / 0.88);
    first.x = lerp(first.x, BASES[1][0] + 1, cover);
    first.y = lerp(first.y, BASES[1][1] + 0.55, cover);
    if (cover > 0 && cover < 1) first.pose = runFrame;
    if (time > play.throwStart + 0.19) first.pose = CATCH + 1;
  } else if (game && play.type === GROUND && time >= play.throwStart) {
    // The pitcher covers first when the first baseman has to charge the ball.
    const cover = clamp01((time - play.throwStart) / 0.56);
    pitcher.x = lerp(pitcher.x, BASES[1][0] + 1, cover);
    pitcher.y = lerp(pitcher.y, BASES[1][1] + 0.55, cover);
    pitcher.face = cover < 0.8 ? 1 : -1;
    pitcher.pose = cover < 0.8 ? runFrame : CATCH + 1;
  }

  const batter = actors[BATTER_ID];
  if (!bullpen) {
    const sinceContact = time - CONTACT;
    let pose = time > PITCH_RELEASE && time <= CONTACT ? SWING + 1 : SWING;
    if (play.flight > 0 && sinceContact > 0 && sinceContact < 0.33) pose = sinceContact < 0.11 ? SWING + 2 : SWING + 3;
    if (play.strikeout && sinceContact > 0 && sinceContact < 0.25) pose = SWING + 2;
    actorAt(batter, st.batterSpot, sheets.batter, st.batSide, pose);
    const runStart = CONTACT + 0.24;
    if (game && time > runStart && (play.advance || play.type === GROUND || play.walk)) {
      const progress = clamp01((time - runStart) / (play.runTime - 0.24));
      const destination = play.advance || (play.type === GROUND ? 0.94 : 1);
      batter.sheet = sheets.runner;
      runBases(batter, progress * destination, time, play.type === HOMER || play.walk);
      if (progress === 1) {
        batter.pose = READY;
        batter.visible = play.type !== HOMER;
      }
    }
  }
  if (game) {
    for (let base = 1; base <= 3; base++) {
      if (!(st.occupied & (1 << base))) continue;
      const runner = actors[UMPIRE_ID + base];
      actorAt(runner, BASES[base], sheets.runner, base < 2 ? -1 : 1, READY + 1);
      runner.y -= 1.3;
      const forced = play.walk && (st.occupied & ((2 << base) - 2)) === ((2 << base) - 2);
      const advance = play.advance || (forced ? 1 : 0);
      const runStart = CONTACT + 0.05;
      if (!advance || time <= runStart) continue;
      const progress = clamp01((time - runStart) / (play.runTime - 0.05));
      const position = base + advance * progress;
      if (position >= 4) runner.visible = false;
      else {
        runBases(runner, position, time, play.type === HOMER || forced);
        if (progress === 1) runner.pose = READY;
      }
    }
  }
  st.playerActor = playerPitches ? pitcher : batter;
  st.playerActor.player = true;
}

function stageBall(st) {
  const { play, ball } = st;
  const time = play.time;
  ball.visible = !st.reduced && time >= PITCH_RELEASE && st.mode !== "rest" &&
    !(st.mode === "practice" && st.trainFocus === "rest");
  if (!ball.visible) return;
  const bullpen = st.mode === "practice" && st.trainFocus === "pit";
  const from = bullpen ? PRACTICE_PITCHER : st.mode === "practice" ? PRACTICE_COACH : FIELD_POSITIONS.P;
  const to = bullpen ? PRACTICE_CATCHER : PITCH_ZONE;
  ball.shadow = true;
  if (time < CONTACT) {
    const p = clamp01((time - PITCH_RELEASE) / (CONTACT - PITCH_RELEASE));
    ball.x = lerp(from[0], to[0] + (play.type === BALL ? -0.98 : 0), p);
    ball.y = lerp(from[1] - 0.5, to[1], p);
    ball.height = lerp(1.95, play.type === BALL ? 0.67 : 1.06, p);
  } else if (!play.flight && time < CONTACT + 0.12) {
    const p = (time - CONTACT) / 0.12;
    const catchSpot = bullpen ? PRACTICE_CATCHER : FIELD_POSITIONS.C;
    ball.x = lerp(to[0] + (play.type === BALL ? -0.98 : 0), catchSpot[0] - 0.55, p);
    ball.y = lerp(to[1], catchSpot[1], p);
    ball.height = lerp(1.06, 1.1, p);
  } else if (play.flight && time <= play.landing) {
    const p = clamp01((time - CONTACT) / play.flight);
    ball.x = lerp(to[0], play.targetX, p);
    ball.y = lerp(to[1], play.targetY, p);
    const end = play.type === FLY ? 2 : 0.11;
    ball.height = lerp(1.06, end, p) + 4 * play.arc * p * (1 - p);
    if (play.type === GROUND) ball.height += Math.abs(Math.sin(p * Math.PI * 3)) * (1 - p) * 0.8;
    if (play.type === HOMER && p > 0.84) ball.shadow = false;
  } else if (play.type === GROUND && time >= play.throwStart && time <= play.callAt) {
    const p = (time - play.throwStart) / (play.callAt - play.throwStart);
    ball.x = lerp(play.targetX, BASES[1][0], p);
    ball.y = lerp(play.targetY, BASES[1][1], p);
    ball.height = 1.35 + 2.6 * p * (1 - p);
  } else {
    ball.visible = false;
  }
}

function pixelShadow(ctx, x, y, width, depth) {
  const shade = "#17251e55";
  rect(ctx, shade, x - width, y - 1, width * 2 + 1, depth);
  if (depth > 1) rect(ctx, shade, x - width + 2, y + depth - 1, width * 2 - 3, 1);
}

function spriteScale(point, sheet) {
  return Math.min(MAX_SPRITE_SCALE, 0.68 * (0.49 + 0.156 * point.scale)) * sheet.scale;
}

function drawActor(ctx, actor, st) {
  const p = actor.point;
  const size = spriteScale(p, actor.sheet);
  const { atlas, first } = actor.sheet;
  const top = p.y - Math.round(21 * size);
  if (actor.player && st.hotStreak) {
    rect(ctx, "#ffd66347", p.x - 6, p.y - 2, 13, 4);
    rect(ctx, "#ffdd7970", p.x - 3, p.y + 2, 7, 1);
  }
  const mirrored = actor.face < 0;
  const anchor = mirrored ? SPRITE_W - SPRITE_X - 1 : SPRITE_X;
  ctx.drawImage(atlas, (actor.pose - first) * SPRITE_W, mirrored ? SPRITE_H : 0, SPRITE_W, SPRITE_H,
    p.x - Math.round(anchor * size), p.y - Math.round(SPRITE_FLOOR * size),
    Math.round(SPRITE_W * size), Math.round(SPRITE_H * size));
  if (!actor.player) return;
  if (st.isTired) {
    rect(ctx, "#205775", p.x + 6, top + 4, 2, 3);
    rect(ctx, "#62d8fc", p.x + 7, top + 4, 1, 2);
  }
  if (st.isInjured) {
    rect(ctx, "#fff0c5", p.x - 5, top + 12, 4, 2);
    rect(ctx, "#e56956", p.x - 4, top + 12, 1, 2);
  }
  rect(ctx, OUTLINE, p.x - 4, top - 5, 9, 2);
  rect(ctx, OUTLINE, p.x - 2, top - 3, 5, 2);
  rect(ctx, "#ffdf68", p.x - 3, top - 5, 7, 1);
  rect(ctx, "#ffdf68", p.x - 1, top - 4, 3, 1);
  rect(ctx, "#fff7c8", p.x, top - 3, 1, 1);
}

function drawScene(ctx, st) {
  const { actors, depthOrder, ball } = st;
  ctx.drawImage(st.scene, 0, 0);
  let count = 0;
  for (const actor of actors) {
    if (!actor.visible) continue;
    projectInto(actor.point, actor.x, actor.y);
    let i = count++;
    while (i > 0 && depthOrder[i - 1].point.depth < actor.point.depth) {
      depthOrder[i] = depthOrder[i - 1];
      i--;
    }
    depthOrder[i] = actor;
    const width = Math.round(5 * spriteScale(actor.point, actor.sheet));
    pixelShadow(ctx, actor.point.x, actor.point.y, width, width > 4 ? 2 : 1);
  }
  if (ball.visible && ball.shadow) {
    const ground = projectInto(ball.ground, ball.x, ball.y);
    pixelShadow(ctx, ground.x, ground.y, ground.scale > 3 ? 2 : 1, 1);
  }
  // Match the vertical exaggeration of the pixel sprites near a release or catch.
  if (ball.visible) projectInto(ball.point, ball.x, ball.y, ball.height + Math.min(2.3, ball.height * 0.8));
  let drewBall = false;
  for (let i = 0; i < count; i++) {
    if (ball.visible && !drewBall && depthOrder[i].point.depth < ball.point.depth) {
      drawBall(ctx, ball.point);
      drewBall = true;
    }
    drawActor(ctx, depthOrder[i], st);
  }
  if (ball.visible && !drewBall) drawBall(ctx, ball.point);
}

function drawBall(ctx, p) {
  const size = p.scale > 2.8 ? 3 : 2;
  rect(ctx, "#513a3a", p.x - 1, p.y - 1, size + 1, size + 1);
  rect(ctx, "#fff7df", p.x - 1, p.y - 1, size, size);
  if (size === 3) rect(ctx, "#d08067", p.x + 1, p.y, 1, 1);
}

function callPlay(st) {
  const play = st.play;
  if (!play.madeContact && play.flight && play.time >= CONTACT) {
    play.madeContact = true;
    if (st.tickSpeed > 125) {
      const spot = projectInto(st.effectPoint, 0, 0, 1.35);
      st.spawnSparks(spot.x, spot.y, 5, CONTACT_COLORS);
    }
  }
  if (play.called || play.time < play.callAt) return;
  play.called = true;
  if (st.mode !== "game") return;
  const { x, y, head } = popupAnchor(st);
  if (play.type === HOMER) {
    st.spawnBubble(x, head, "HOMERUN!!", "#ffe259", "#8c1d00");
    st.spawnSparks(x, y, st.tickSpeed <= 125 ? 6 : 16, HOMER_COLORS);
    st.spawnRing(x, y, "#ffe259", 27);
  } else if (play.advance) {
    st.spawnBubble(x, head, play.type === DOUBLE ? "DOUBLE!" : "BASE HIT!", "#fff7d6", "#3b2618");
    if (st.tickSpeed > 125) st.spawnSparks(x, y, 8, CONTACT_COLORS);
    st.spawnRing(x, y, "#ffe655", 17);
  } else if (play.strikeout) {
    st.spawnBubble(x, head, "K!", "#ffe5e5", "#991b1b");
    st.spawnSparks(x, y, st.tickSpeed <= 125 ? 5 : 10, K_COLORS);
    st.spawnRing(x, y, "#ff786e", 18);
  } else {
    const text = play.type === FOUL ? "FOUL" : play.type === BALL ? play.walk ? "WALK" : "BALL" :
      play.type === STRIKE ? "STRIKE" : play.type === GROUND ? "OUT AT FIRST" : "FLY OUT";
    st.spawnBubble(x, head, text, "#ebefde", "#263941");
  }
}

function popupAnchor(st) {
  const player = st.playerActor;
  const p = projectInto(st.effectPoint, player.x, player.y);
  const size = spriteScale(p, player.sheet);
  st.popup.x = p.x;
  st.popup.y = p.y - Math.round(11 * size);
  st.popup.head = p.y - Math.round(25 * size);
  return st.popup;
}

function colorKey(colors) {
  return `${colors.primary}/${colors.secondary}/${colors.accent}/${colors.cap ?? colors.primary}`;
}

function linearChannel(channel) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function jerseyColorMetrics(hex) {
  const rgb = Number.parseInt(hex.slice(1), 16);
  const r = (rgb >> 16 & 255) / 255;
  const g = (rgb >> 8 & 255) / 255;
  const b = (rgb & 255) / 255;
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  let hue = null;
  if (chroma >= 0.05) {
    if (max === r) hue = (g - b) / chroma;
    else if (max === g) hue = 2 + (b - r) / chroma;
    else hue = 4 + (r - g) / chroma;
    hue = (hue * 60 + 360) % 360;
  }
  const luminance = 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b);
  return { hue, luminance };
}

function contrastingOpponent(club, opponent) {
  const home = jerseyColorMetrics(club.primary);
  const away = jerseyColorMetrics(opponent.primary);
  const minLuminanceGap = 0.12;
  const hueGap = Math.abs(home.hue - away.hue);
  const similarHue = home.hue != null && away.hue != null && Math.min(hueGap, 360 - hueGap) < 60;
  if (!similarHue && Math.abs(home.luminance - away.luminance) >= minLuminanceGap) return opponent;
  return Math.abs(home.luminance - jerseyColorMetrics(AWAY_GREY.primary).luminance) >= minLuminanceGap ? AWAY_GREY : AWAY_BLUE;
}

function updateArt(st) {
  const { theme, clubColors } = st;
  const fieldKey = `${theme}/${colorKey(clubColors)}`;
  if (st.fieldKey !== fieldKey) {
    st.fieldKey = fieldKey;
    drawField(st.fieldCtx, theme, clubColors);
    st.sceneDirty = true;
    const backdrop = loadBackdrop(theme);
    if (backdrop !== st.backdrop && backdrop.listeners) {
      backdrop.listeners.push(() => {
        if (st.backdrop === backdrop && backdrop.image && st.box.isConnected) {
          st.sceneDirty = true;
          st.startLoop();
        }
      });
    }
    st.backdrop = backdrop;
  }

  const fielding = st.mode === "game" && !st.isPitcher ? st.oppColors : clubColors;
  const batting = st.mode === "game" && st.isPitcher ? st.oppColors : clubColors;
  const skin = SKINS[st.face % SKINS.length];
  const sheetsKey = `${colorKey(clubColors)}/${colorKey(fielding)}/${colorKey(batting)}/${st.face}/${st.gearTier}/${st.mode}/${st.isPitcher}`;
  if (st.sheetsKey !== sheetsKey) {
    st.sheetsKey = sheetsKey;
    st.sheets.field = makeSpriteSheet(fielding, SKINS[1], 0, "fielder");
    st.sheets.playerField = makeSpriteSheet(clubColors, skin, st.gearTier, "fielder");
    st.sheets.catcher = makeSpriteSheet(fielding, SKINS[2], 0, "catcher");
    st.sheets.batter = makeSpriteSheet(batting, st.mode === "game" && st.isPitcher ? SKINS[3] : skin,
      st.mode === "game" && st.isPitcher ? 0 : st.gearTier, "batter");
    st.sheets.runner = makeSpriteSheet(batting, skin, 0, "runner");
  }
}

function composeScene(st) {
  if (!st.sceneDirty) return;
  const ctx = st.sceneCtx;
  drawBackdrop(ctx, st.theme, st.clubColors);
  if (st.backdrop.image) drawBackdropImage(ctx, st.backdrop.image);
  ctx.drawImage(st.fieldCtx.canvas, 0, 0);
  st.sceneDirty = false;
}

function drawEffects(ctx, st, dt) {
  let count = 0;
  for (const ring of st.rings) {
    ring.life -= dt;
    if (ring.life <= 0 || st.reduced) continue;
    const radius = Math.round(3 + (ring.maxR - 3) * (1 - ring.life / 20));
    ctx.strokeStyle = ring.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    st.rings[count++] = ring;
  }
  st.rings.length = count;
  count = 0;
  for (const spark of st.sparks) {
    spark.life -= dt;
    if (spark.life <= 0) continue;
    if (!st.reduced) {
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vy += 0.1 * dt;
    }
    rect(ctx, spark.color, Math.round(spark.x), Math.round(spark.y), spark.size, spark.size);
    st.sparks[count++] = spark;
  }
  st.sparks.length = count;
  count = 0;
  ctx.font = "bold 9px monospace";
  for (const bubble of st.bubbles) {
    bubble.life -= dt;
    if (bubble.life <= 0) continue;
    if (!st.reduced) bubble.y -= 0.34 * dt;
    bubble.width ||= Math.ceil(ctx.measureText(bubble.text).width) + 10;
    const x = Math.round(Math.max(2, Math.min(NW - bubble.width - 2, bubble.x - bubble.width / 2)));
    const y = Math.round(bubble.y) - 14;
    rect(ctx, "#3b2618", x - 1, y - 1, bubble.width + 2, 16);
    rect(ctx, bubble.bg, x, y, bubble.width, 14);
    ctx.fillStyle = bubble.fg;
    ctx.fillText(bubble.text, x + 5, y + 10);
    st.bubbles[count++] = bubble;
  }
  st.bubbles.length = count;
}

export function createKairoStage(player, league, season) {
  const box = document.createElement("div");
  box.className = "kairo-stage-card";
  box.dataset.keep = "kairo-stage";
  const hud = document.createElement("div");
  hud.className = "kairo-stage-hud";
  hud.innerHTML = `<span class="kairo-badge" data-k="mode">PRACTICE</span><span class="kairo-streak" data-k="streak" hidden>HOT!</span><span class="kairo-ticker" data-k="ticker">PLAY BALL!</span>`;
  box.appendChild(hud);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = makeCanvas(Math.round(CW * dpr), Math.round(CH * dpr));
  canvas.className = "kairo-stage-canvas pixel-canvas";
  canvas.style.aspectRatio = "2 / 1";
  box.appendChild(canvas);
  const display = canvas.getContext("2d", { alpha: false });
  display.imageSmoothingEnabled = false;
  const frameBuffer = makeCanvas(NW, NH);
  const ctx = frameBuffer.getContext("2d", { alpha: false });
  const scene = makeCanvas(NW, NH);
  const sceneCtx = scene.getContext("2d", { alpha: false });
  const fieldCtx = makeCanvas(NW, NH).getContext("2d");
  ctx.imageSmoothingEnabled = false;
  sceneCtx.imageSmoothingEnabled = false;
  fieldCtx.imageSmoothingEnabled = false;

  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const st = {
    box, scene, sceneCtx, fieldCtx,
    reduced: Boolean(motion?.matches), sceneDirty: true,
    mode: "practice", label: "TRAINING", isPitcher: false, hotStreak: false,
    trainFocus: "bat", clubColors: CLUB_DEFAULT, stadiumType: "open_modern", oppColors: OPP_DEFAULT,
    face: 0, gearTier: 0, isTired: false, isInjured: false, tickSpeed: 500,
    actors: Array.from({ length: 14 }, createActor), depthOrder: new Array(14),
    sheets: { coach: makeSpriteSheet(COACH, SKINS[1], 0, "fielder"), umpire: makeSpriteSheet(UMPIRE, SKINS[0], 0, "umpire") },
    play: {}, ball: { point: {}, ground: {} }, balls: 0, strikes: 0, outs: 0, occupied: 2,
    batterSpot: [-2.1, 0.3], batSide: 1, throwSide: 1,
    popup: {}, effectPoint: {}, weekKs: 0, lastActionSig: "", lastResultWeek: -1,
    bubbles: [], sparks: [], rings: [], rafId: null, lastTs: 0, milestoneTimer: null,
    spawnBubble, spawnSparks, spawnRing, triggerMilestone, startLoop,
  };
  box._kairoState = st;

  function spawnBubble(x, y, text, bg, fg) {
    const cap = st.tickSpeed <= 250 ? 1 : 2;
    while (st.bubbles.length >= cap) st.bubbles.shift();
    let safeY = Math.max(22, Math.min(NH - 12, y));
    for (const prev of st.bubbles) {
      if (Math.abs(prev.y - safeY) < 16) safeY = Math.max(18, prev.y - 17);
    }
    st.bubbles.push({ x, y: safeY, text, bg, fg, width: 0, life: st.tickSpeed <= 250 ? 44 : 58 });
  }

  function spawnSparks(x, y, count, colors) {
    const actual = st.reduced ? Math.min(count, 4) : count;
    for (let i = 0; i < actual; i++) {
      if (st.sparks.length >= MAX_SPARKS) st.sparks.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.8 + Math.random() * 1.9;
      st.sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 0.6,
        color: colors[i % colors.length], size: Math.random() < 0.35 ? 3 : 2,
        life: 16 + Math.floor(Math.random() * 14) });
    }
  }

  function spawnRing(x, y, color, maxR = 26) {
    if (st.reduced) return;
    if (st.rings.length >= MAX_RINGS) st.rings.shift();
    st.rings.push({ x, y, maxR, color, life: 20 });
  }

  function triggerMilestone() {
    if (st.reduced) return;
    box.classList.remove("is-milestone");
    void box.offsetWidth;
    box.classList.add("is-milestone");
    if (st.milestoneTimer) clearTimeout(st.milestoneTimer);
    st.milestoneTimer = setTimeout(() => {
      box.classList.remove("is-milestone");
      st.milestoneTimer = null;
    }, 650);
  }

  function frame(ts) {
    st.rafId = null;
    if (!box.isConnected) {
      stopLoop();
      return;
    }
    if (document.hidden) {
      st.lastTs = 0;
      return;
    }
    const dt = st.lastTs ? Math.min(50, Math.max(0, ts - st.lastTs)) : 1000 / 60;
    st.lastTs = ts;
    st.reduced = Boolean(motion?.matches);
    const recovery = st.mode === "rest" || st.mode === "practice" && st.trainFocus === "rest";
    if (!st.reduced) {
      const speed = st.tickSpeed <= 125 ? 4 : st.tickSpeed <= 250 ? 2 : 1;
      st.play.time += dt * speed / 1000;
      if (recovery) st.play.time %= st.mode === "practice" ? JOG_SECONDS * 2 : 2.4;
      else if (st.play.time >= st.play.end) {
        finishPlay(st);
        beginPlay(st);
      }
    }
    composeScene(st);
    stageActors(st);
    stageBall(st);
    if (!st.reduced && !recovery) callPlay(st);
    drawScene(ctx, st);
    drawEffects(ctx, st, dt * 0.06);
    display.drawImage(frameBuffer, 0, 0, canvas.width, canvas.height);
    if (!st.reduced || st.bubbles.length || st.sparks.length) st.rafId = requestAnimationFrame(frame);
    else stopLoop();
  }

  function startLoop() {
    document.addEventListener("visibilitychange", onVisibility);
    if (st.rafId != null || document.hidden) return;
    st.lastTs = 0;
    st.rafId = requestAnimationFrame(frame);
  }

  function stopLoop() {
    if (st.rafId != null) cancelAnimationFrame(st.rafId);
    st.rafId = null;
    st.lastTs = 0;
    document.removeEventListener("visibilitychange", onVisibility);
  }

  function onVisibility() {
    if (!box.isConnected) stopLoop();
    else if (document.hidden) {
      if (st.rafId != null) cancelAnimationFrame(st.rafId);
      st.rafId = null;
      st.lastTs = 0;
    } else startLoop();
  }

  updateKairoStage(box, player, league, season, state.tickSpeed);
  return box;
}

export function updateKairoStage(box, player, league, season, tickSpeed = 500) {
  if (!box?._kairoState) return;
  const st = box._kairoState;
  st.tickSpeed = Number(tickSpeed) || 500;
  const isFast4x = st.tickSpeed <= 125;
  const isFast2x = !isFast4x && st.tickSpeed <= 250;
  st.face = Math.abs(player?.avatar?.face | 0);
  st.isPitcher = player?.role === "pitcher" || player?.archetype === "fireballer" || player?.archetype === "finesse_pit";
  const hands = decodeMainHand(player?.hand);
  const bats = player?.bats ?? hands.bats;
  // Switch hitters use the left-handed box against the right-handed opponent.
  st.batSide = bats === "L" || bats === "S" ? -1 : 1;
  st.throwSide = (player?.throws ?? hands.throws) === "L" ? -1 : 1;
  const gearCount = player?.ownedShopItems?.length ?? 0;
  st.gearTier = gearCount >= 6 ? 3 : gearCount >= 3 ? 2 : gearCount >= 1 ? 1 : 0;
  st.isTired = (player?.stamina ?? 100) < 30;
  st.isInjured = Boolean(player?.injury);
  const myClub = getClubById(player?.clubId);
  st.clubColors = myClub?.colors ?? CLUB_DEFAULT;
  st.stadiumType = myClub?.stadium?.type ?? "open_modern";

  const week = (season?.weekIndex ?? 0) + 1;
  const actions = season?.weekActions ?? [];
  const latestAction = actions.at(-1);
  const recent = latestAction?.action || season?.lastAction || "";
  const results = season?.weekResults ?? [];
  const isFinal = season?.isFinal || season?.inPostseason ||
    (season === state.season && Boolean(state.pendingFinal || state.pendingPostseason));
  const isGameWeek = isFinal || season?.dayIndex >= 5 || (results.length > 0 && actions.length === 0);
  const ko = getLocale() === "ko";
  if (recent === "rest" && !isFinal) {
    st.mode = "rest";
    st.label = ko ? "휴식 & 회복" : "REST & RECOVERY";
  } else if (isGameWeek) {
    st.mode = "game";
    st.label = ko ? "경기일" : "MATCH DAY";
  } else {
    st.mode = "practice";
    st.label = ko ? "구단 훈련" : "CLUB PRACTICE";
  }

  const recentStat = latestAction?.stat || latestAction?.trainingKey || season?.lastTrainingKey || "";
  if (recent === "rest" || /rest|recover|stamina|mental/i.test(recentStat)) st.trainFocus = "rest";
  else if (/velocity|control|breaking|pitch/i.test(recentStat)) st.trainFocus = "pit";
  else if (/contact|power|eye|speed|defense|bat/i.test(recentStat)) st.trainFocus = "bat";
  else st.trainFocus = st.isPitcher ? "pit" : "bat";
  st.theme = getStageBackdropTheme(player?.stage, st.stadiumType, isFinal ? "final" : st.mode);

  let totalHr = 0;
  let totalH = 0;
  let totalK = 0;
  let hotFromGame = false;
  let opponentId;
  for (const result of results) {
    const b = result?.mainPlayer?.batterBox;
    const p = result?.mainPlayer?.pitcherBox;
    totalHr += b?.hr ?? 0;
    totalH += b?.h ?? 0;
    totalK += p?.pK ?? 0;
    hotFromGame ||= Boolean(b?.hr > 0 || b?.h >= 2 || p?.pK >= 5 || p?.w > 0 || p?.sv > 0);
    if (result?.home?.team?.isPlayerTeam) opponentId = result.away?.team?.clubId;
    else if (result?.away?.team?.isPlayerTeam) opponentId = result.home?.team?.clubId;
  }
  const myTeam = league?.teams?.find(team => team.isPlayerTeam);
  const nextGame = myTeam && league?.schedule?.[week - 1]?.find(game => game.home === myTeam.id || game.away === myTeam.id);
  if (nextGame && (season?.dayIndex >= 5 || !opponentId)) {
    const opponentTeam = nextGame.home === myTeam.id ? nextGame.away : nextGame.home;
    opponentId = league.teams.find(team => team.id === opponentTeam)?.clubId;
  }
  st.oppColors = contrastingOpponent(st.clubColors, getClubById(opponentId)?.colors ?? OPP_DEFAULT);
  st.weekKs = totalK;
  st.hotStreak = (player?.condition ?? 50) >= 82 || hotFromGame;
  box.classList.toggle("is-hot-streak", st.hotStreak);
  st.batterSpot[0] = (st.mode === "game" && st.isPitcher ? -1 : -st.batSide) * 2.28;
  if (st.mode === "game" && st.isPitcher) st.batSide = 1;
  updateArt(st);
  const layout = `${st.mode}/${st.trainFocus}/${st.isPitcher}/${st.batSide}/${st.throwSide}`;
  if (st.layout !== layout) {
    st.layout = layout;
    st.strikes = 0;
    st.balls = 0;
    st.outs = 0;
    st.occupied = 2;
    beginPlay(st);
    stageActors(st);
  }
  const { x, y, head } = popupAnchor(st);

  // Map real action and weekly result bursts onto the character's current position.
  const actionSig = `${week}-${season?.dayIndex ?? 0}-${actions.length}`;
  if (latestAction && actionSig !== st.lastActionSig) {
    st.lastActionSig = actionSig;
    if (latestAction.action === "train" && latestAction.result?.gained) {
      const entries = Object.entries(latestAction.result.gained).filter(([, value]) => value > 0);
      const first = entries[0];
      const abbr = first && (STAT_ABBR[first[0]] || first[0].slice(0, 3).toUpperCase());
      if (latestAction.result.coachCombo) {
        st.spawnBubble(x, head, "! COMBO!!", "#fde047", "#7a2e00");
        if (!isFast4x) {
          st.spawnSparks(x, y, isFast2x ? 8 : 12, ["#fde047", "#38bdf8", "#ffffff"]);
          if (!isFast2x) st.spawnRing(x, y, "#fde047", 26);
        }
      } else if (latestAction.result.critical) {
        if (first) st.spawnBubble(x, head, `CRIT +${abbr}!`, "#ffe259", "#7a2e00");
        if (!isFast4x) {
          st.spawnSparks(x, y, isFast2x ? 8 : 14, ["#ffe259", "#ff9f1c", "#ffffff"]);
          if (!isFast2x) {
            st.spawnRing(x, y, "#ffe259", 28);
            st.triggerMilestone();
            sfx("statUp");
          }
        }
      } else if (!isFast2x && !isFast4x && first) {
        st.spawnBubble(x, head, `+${abbr} +${first[1].toFixed(1)}`, "#fff7d6", "#4a2c10");
        st.spawnSparks(x, y, 4, CONTACT_COLORS);
      }
    } else if (latestAction.action === "rest" && !isFast2x && !isFast4x) {
      st.spawnBubble(x, head, "+STAMINA!", "#d4ffdc", "#1d5c2a");
    }
  }
  if (results.length > 0 && week !== st.lastResultWeek) {
    st.lastResultWeek = week;
    if (totalHr > 0) {
      st.spawnSparks(x, y, isFast4x ? 8 : isFast2x ? 14 : 20, HOMER_COLORS);
      if (!isFast4x) st.spawnRing(x, y, "#ffe259", 34);
      st.spawnBubble(x, head, totalHr > 1 ? `${totalHr} HR!!` : "HOMERUN!!", "#ffe259", "#8c1d00");
      if (!isFast4x) st.triggerMilestone();
    } else if (totalK >= 4) {
      st.spawnSparks(x, y, isFast4x ? 6 : isFast2x ? 10 : 14, K_COLORS);
      if (!isFast4x) st.spawnRing(x, y, "#ff5757", 26);
      st.spawnBubble(x, head, `${totalK} K!`, "#ffe5e5", "#991b1b");
    } else if (totalH > 0) {
      if (!isFast4x) {
        st.spawnSparks(x, y, isFast2x ? 6 : 10, CONTACT_COLORS);
        if (!isFast2x) st.spawnRing(x, y, "#ffe655", 20);
      }
      st.spawnBubble(x, head, totalH > 1 ? `${totalH} HITS!` : "BASE HIT!", "#fff7d6", "#3b2618");
    }
  }

  const modeEl = box.querySelector("[data-k='mode']");
  const streakEl = box.querySelector("[data-k='streak']");
  const tickEl = box.querySelector("[data-k='ticker']");
  if (modeEl) {
    modeEl.textContent = st.label;
    modeEl.dataset.mode = st.mode;
  }
  if (streakEl) streakEl.hidden = !st.hotStreak;
  if (tickEl) {
    const yr = player?.grade ?? 1;
    const fallback = player?.teamName || league?.name || "CLUB";
    const name = ko ? myClub?.shortNameKo || myClub?.nameKo || fallback : myClub?.shortNameEn || myClub?.nameEn || fallback;
    tickEl.textContent = ko ? `${name} · ${yr}년차 ${week}주` : `${name} · Y${yr} W${week}`;
  }
  st.startLoop();
}
