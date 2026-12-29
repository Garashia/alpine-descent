// Procedural 5,600 m alpine massif (~15 km irregular average radius).
// Coordinate system: +X = East, -Z = North, +Y = meters above sea level.

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const u = clamp((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
export const smoother = (a, b, v) => {
  const u = clamp((v - a) / (b - a), 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
};

// Fast deterministic 2D value noise (zero allocations, smooth quintic interpolation).
function hash2(ix, iz) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + 1442695041;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function noise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += (noise2(x * freq, z * freq) * 2 - 1) * amp;
    norm += amp;
    // Slight rotation per octave reduces grid alignment artifacts.
    const nx = x * 0.8 - z * 0.6;
    const nz = x * 0.6 + z * 0.8;
    x = nx + 17.3;
    z = nz - 11.7;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

export function ridgedFbm(x, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const raw = noise2(x * freq, z * freq) * 2 - 1;
    let signal = 1 - Math.sqrt(raw * raw + 0.025);
    signal = Math.max(0, signal);
    signal *= signal * weight;
    weight = clamp(signal * 1.9, 0.25, 1.0);
    sum += signal * amp;
    norm += amp;
    const nx = x * 0.8 - z * 0.6;
    const nz = x * 0.6 + z * 0.8;
    x = nx - 23.1;
    z = nz + 9.4;
    freq *= 2.07;
    amp *= 0.5;
  }
  return sum / norm;
}

// Primary peak shifted off origin to keep the massif asymmetric.
export const SUMMIT_POS = { x: -420, z: -660 };
export const TARGET_SUMMIT_ALT = 5600;
export const WORLD_BASE_ALT = 900;
export const CLOUD_SEA_ALT = 2040;

// Major radiating ridges (irregular lengths, widths, curvature).
const RIDGES = [
  // angle(rad from +X toward +Z), length(m), width(m), heightBoost, curveAmp, curveFreq, curvePhase
  { a: -2.42, len: 16200, w: 3000, h: 1.00, ca: 0.24, cf: 2.3, cp: 0.4 }, // NW Knife Ridge
  { a: -1.52, len: 12900, w: 3100, h: 0.96, ca: -0.22, cf: 1.9, cp: 1.2 }, // North Glacier Shoulder
  { a: -0.58, len: 15800, w: 3500, h: 0.94, ca: 0.19, cf: 2.1, cp: 2.1 }, // NE Satellite Ridge
  { a:  0.14, len: 17900, w: 3900, h: 0.88, ca: -0.25, cf: 1.7, cp: 0.9 }, // East Sun Ridge
  { a:  1.24, len: 16400, w: 4200, h: 0.86, ca: 0.17, cf: 2.2, cp: 1.8 }, // SE Gondola / Forest Spur
  { a:  2.22, len: 11800, w: 2900, h: 0.90, ca: -0.20, cf: 2.5, cp: 0.2 }, // SW Crag Arete
  { a:  2.96, len: 14600, w: 3200, h: 0.92, ca: 0.26, cf: 2.0, cp: 2.8 }, // West Avalanche Spine
];

// Secondary peaks that give the massif a dramatic multi-peak alpine skyline.
export const PEAKS = [
  { id: 'main', name: '主峰・ガラシア頂', x: -420, z: -660, r: 6600, h: 3850, sharp: 1.05 },
  { id: 'east', name: '東峰（サンピーク）', x: 3850, z: -2650, r: 5200, h: 3150, sharp: 1.04 },
  { id: 'west', name: '西尖峰（レーダー岳）', x: -4250, z: 1650, r: 4700, h: 2880, sharp: 1.08 },
  { id: 'nw',   name: '白針峰（ノーススパイア）', x: -6200, z: -4700, r: 4600, h: 2560, sharp: 1.12 },
  { id: 'sw',   name: '黒岳（ドームピーク）', x: -5050, z: 6200, r: 4400, h: 2150, sharp: 0.98 },
  { id: 'se',   name: '南東肩（展望丘）', x: 3600, z: 3450, r: 5100, h: 1920, sharp: 0.95 },
  { id: 'farE', name: '朝霧峰', x: 8600, z: 1100, r: 4900, h: 1650, sharp: 1.02 },
  { id: 'farN', name: '北蒼峰', x: -600, z: -7200, r: 4500, h: 1820, sharp: 1.04 },
];

// Glacial valleys / bowls carved between ridges to forbid circular contours.
const VALLEYS = [
  // Center along valley spline starts near upper cirque and sweeps outward
  { ax: 1200, az: -1500, bx: 7800, bz: -8900, w: 3200, depth: 780 }, // NE Lake Valley
  { ax: 2400, az: 1600, bx: 11500, bz: 8800, w: 3400, depth: 820 },  // East-SE Grand Valley
  { ax: -1100, az: 1800, bx: -1800, bz: 12600, w: 3100, depth: 880 }, // South Powder Valley
  { ax: -2300, az: -300, bx: -12400, bz: 1900, w: 2800, depth: 720 }, // West Cirque Valley
  { ax: -1900, az: -2300, bx: -9800, bz: -9800, w: 3000, depth: 840 }, // NW Glacial Fjord
  { ax: 600, az: -2400, bx: 1600, bz: -12600, w: 2700, depth: 660 },  // North Blue Chute
  { ax: -1400, az: 4800, bx: -7600, bz: 11800, w: 2700, depth: 620 }, // SW Canyon Valley
];

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? clamp(((px - ax) * dx + (pz - az) * dz) / len2, 0, 1) : 0;
  return { d: Math.hypot(px - (ax + dx * t), pz - (az + dz * t)), t };
}

// Irregular mountain massif boundary radius (~11.5 km to ~18.5 km, average ~15 km).
export function perimeterRadius(angle) {
  return (
    15000 +
    1950 * Math.sin(angle * 2 + 0.55) +
    1450 * Math.cos(angle * 3 - 0.9) +
    1050 * Math.sin(angle * 5 + 1.4) +
    680 * Math.cos(angle * 7 - 2.1) +
    420 * Math.sin(angle * 11 + 0.3)
  );
}

export function isInsideMassif(x, z, margin = 0) {
  const ox = x - SUMMIT_POS.x * 0.45;
  const oz = z - SUMMIT_POS.z * 0.45;
  const ang = Math.atan2(oz, ox);
  return Math.hypot(ox, oz) <= perimeterRadius(ang) - margin;
}

// Special flat / sculpted zones blended smoothly into the massif heightfield.
export const BASE_VILLAGE = { x: 2450, z: 9250, radius: 220, blend: 460 };
export const FROZEN_LAKE = { x: 5850, z: -5950, rx: 1080, rz: 690, rot: -0.52 };
export const MID_HUB = { x: 760, z: 3920, radius: 52, blend: 170 };
export const SUMMIT_STATION = { x: -300, z: -480, radius: 22, blend: 75 };
export const HOT_SPRING = { x: -2420, z: 4320, radius: 34, blend: 95 };

// Natural carved halfpipe canyon spline (SE freeride basin).
export const CANYON_PTS = [
  { x: 1480, z: 4820 },
  { x: 1720, z: 5140 },
  { x: 1620, z: 5520 },
  { x: 1960, z: 5880 },
  { x: 2150, z: 6260 },
];

// Core un-flattened terrain height (used to pin flat feature target altitudes once).
function rawTerrain(x, z) {
  // Large-scale domain warp breaks all radial/circular symmetry.
  const wx = fbm(x * 0.000105 + 3.7, z * 0.000105 - 2.1, 3) * 1850;
  const wz = fbm(x * 0.000105 - 5.2, z * 0.000105 + 4.3, 3) * 1850;
  const qx = x + wx;
  const qz = z + wz;

  const dx0 = qx - SUMMIT_POS.x;
  const dz0 = qz - SUMMIT_POS.z;
  const dist0 = Math.hypot(dx0, dz0);
  const ang0 = Math.atan2(dz0, dx0);

  // Anisotropic massif envelope matching irregular perimeter (~15 km average radius).
  const pR = perimeterRadius(ang0);
  const rNorm = dist0 / pR;
  const baseMassif = Math.pow(Math.max(0, 1 - rNorm * 0.90), 1.48) * 1820;

  // Radiating curved mountain ridges (arêtes).
  let ridgeMax = 0;
  let ridgeAdd = 0;
  for (let i = 0; i < RIDGES.length; i++) {
    const r = RIDGES[i];
    const ca = r.a + r.ca * Math.sin(clamp(dist0 / r.len, 0, 1) * Math.PI * r.cf + r.cp);
    const ux = Math.cos(ca);
    const uz = Math.sin(ca);
    const proj = (x - SUMMIT_POS.x) * ux + (z - SUMMIT_POS.z) * uz;
    if (proj > -1400 && proj < r.len) {
      const perp = Math.abs(-(x - SUMMIT_POS.x) * uz + (z - SUMMIT_POS.z) * ux);
      const t = clamp(proj / r.len, 0, 1);
      const tailFade = smooth(-1400, 0, proj);
      const wHere = r.w * (0.42 + 0.85 * Math.pow(t, 0.72));
      const crest = Math.exp(-Math.pow(perp / wHere, 1.55));
      const profile = Math.pow(1 - t, 1.28) * (0.94 + 0.08 * Math.sin(t * 13 + r.cp));
      const contrib = crest * profile * tailFade * r.h * 2080;
      if (contrib > ridgeMax) ridgeMax = contrib;
      ridgeAdd += contrib * 0.22;
    }
  }

  // Secondary satellite peaks & main peak pyramid.
  let peakH = 0;
  for (let i = 0; i < PEAKS.length; i++) {
    const p = PEAKS[i];
    const px = qx - p.x;
    const pz = qz - p.z;
    // Slight directional elongation for realistic tectonic strike lines.
    const d = Math.hypot(px * 0.92 + pz * 0.34, -px * 0.28 + pz * 1.06) / p.r;
    if (d < 1.3) {
      const v = Math.pow(Math.max(0, 1 - d * 0.77), p.sharp * 1.45) * p.h;
      if (v > peakH) peakH = v + peakH * 0.14;
      else peakH += v * 0.14;
    }
  }

  // Combine ridge spines + peaks + broad massif apron.
  let h = WORLD_BASE_ALT + baseMassif + Math.max(ridgeMax, ridgeAdd * 0.8) * 0.66 + peakH * 0.70;

  // Carve asymmetric glacial valleys / cirques.
  for (let i = 0; i < VALLEYS.length; i++) {
    const v = VALLEYS[i];
    const { d, t } = distToSegment(x, z, v.ax, v.az, v.bx, v.bz);
    const vw = v.w * (0.55 + 0.68 * t);
    if (d < vw * 1.9) {
      // Smooth U-shaped cross-section fading cleanly to zero at boundary.
      const edgeFade = 1 - smooth(vw * 1.35, vw * 1.9, d);
      const carve = Math.exp(-Math.pow(d / vw, 2.05)) * edgeFade * (0.28 + 0.72 * Math.sin(Math.min(1, t) * Math.PI * 0.75));
      h -= carve * v.depth * clamp((h - WORLD_BASE_ALT) / 1400, 0.2, 1.05);
    }
  }

  // Multi-scale ridged alpine relief (couloirs, arêtes, sub-ridges) tuned for joyful freeriding.
  const elevFactor = clamp((h - WORLD_BASE_ALT) / 3600, 0.14, 1.1);
  const macroRidge = (ridgedFbm(qx * 0.00034 + 11.4, qz * 0.00034 - 7.8, 3) - 0.34) * (420 + 360 * elevFactor);
  const medChute = (ridgedFbm(x * 0.00092 - 4.1, z * 0.00092 + 6.3, 2) - 0.44) * (62 + 88 * elevFactor);
  const skiRollers =
    fbm(x * 0.0036 + 1.2, z * 0.0036 - 3.4, 2) * (10 + 12 * elevFactor) +
    fbm(x * 0.011 + 9.1, z * 0.011 + 2.7, 1) * 2.1 +
    Math.sin(x * 0.042 + z * 0.025) * 0.35 * (0.5 + 0.5 * elevFactor);

  h += macroRidge + medChute + skiRollers;

  // Sharp distant border fjord wall beyond the ~15 km irregular perimeter (keeps player inside naturally).
  const rawOx = x - SUMMIT_POS.x * 0.45;
  const rawOz = z - SUMMIT_POS.z * 0.45;
  const rawR = Math.hypot(rawOx, rawOz);
  const rawPR = perimeterRadius(Math.atan2(rawOz, rawOx));
  if (rawR > rawPR * 0.90) {
    const t = smooth(rawPR * 0.90, rawPR * 1.18, rawR);
    const outerPeaks = ridgedFbm(x * 0.00032 + 2.0, z * 0.00032 - 5.0, 4);
    const rim = WORLD_BASE_ALT + 950 + outerPeaks * 1950 + Math.sin(rawR * 0.0014) * 260;
    h = lerp(h, Math.max(h, rim), t * t * 0.85);
  }

  // Far outer surrounding range backdrop (18 km - 42 km) for rich horizon depth.
  if (rawR > 16500) {
    const farT = smooth(16500, 22500, rawR);
    const farRange = ridgedFbm(x * 0.00018 - 8.3, z * 0.00018 + 3.1, 4);
    h = Math.max(h, WORLD_BASE_ALT - 120 + farT * (780 + farRange * 2450));
  }

  return Math.max(WORLD_BASE_ALT - 180, h);
}

// Compute exact scale factor so the Main Summit peaks cleanly at ~5,600 m.
const rawSummitH = rawTerrain(SUMMIT_POS.x, SUMMIT_POS.z);
// Search a tiny local neighborhood around SUMMIT_POS for the true highest point.
let peakSampleX = SUMMIT_POS.x;
let peakSampleZ = SUMMIT_POS.z;
let peakSampleH = rawSummitH;
for (let oz = -160; oz <= 160; oz += 20) {
  for (let ox = -160; ox <= 160; ox += 20) {
    const hh = rawTerrain(SUMMIT_POS.x + ox, SUMMIT_POS.z + oz);
    if (hh > peakSampleH) {
      peakSampleH = hh;
      peakSampleX = SUMMIT_POS.x + ox;
      peakSampleZ = SUMMIT_POS.z + oz;
    }
  }
}
SUMMIT_POS.x = peakSampleX;
SUMMIT_POS.z = peakSampleZ;

const ELEV_SCALE = (TARGET_SUMMIT_ALT - WORLD_BASE_ALT) / (peakSampleH - WORLD_BASE_ALT);

function scaledTerrain(x, z) {
  const r = rawTerrain(x, z);
  return WORLD_BASE_ALT + (r - WORLD_BASE_ALT) * ELEV_SCALE;
}

// Pin target plateau elevations once so blending is completely consistent.
export const BASE_ALT = Math.round(scaledTerrain(BASE_VILLAGE.x, BASE_VILLAGE.z));
export const LAKE_ALT = Math.round(scaledTerrain(FROZEN_LAKE.x, FROZEN_LAKE.z) - 26);
export const MID_HUB_ALT = Math.round(scaledTerrain(MID_HUB.x, MID_HUB.z));
export const HOT_SPRING_ALT = Math.round(scaledTerrain(HOT_SPRING.x, HOT_SPRING.z) - 4);
const SUMMIT_PLAT_ALT = Math.round(scaledTerrain(SUMMIT_STATION.x, SUMMIT_STATION.z));

// Small alpine ledges for landmarks & Easter eggs so structures rest naturally on snow.
const SHELF_PADS = [
  { x: SUMMIT_POS.x, z: SUMMIT_POS.z, r: 28, blend: 120, alt: TARGET_SUMMIT_ALT },
  { x: 1620, z: -1680, r: 28, blend: 96 }, // monolith
  { x: 5250, z: -240, r: 34, blend: 108 },  // shrine
  { x: -4450, z: -3480, r: 32, blend: 104 }, // ufo
  { x: -4250, z: 1650, r: 32, blend: 104 },  // radar
  { x: -3620, z: 3560, r: 34, blend: 110 },  // snowmen
  { x: 4180, z: 5120, r: 28, blend: 96 },   // cabin
  { x: 3850, z: -2650, r: 28, blend: 96 },  // probe
].map((p) => ({ ...p, alt: p.alt !== undefined ? p.alt : Math.round(scaledTerrain(p.x, p.z)) }));

// Main terrain height function in meters above sea level.
export function H(x, z) {
  let h = scaledTerrain(x, z);

  // Subtle natural sculpted halfpipe canyon on SE slope.
  let minCd = 1e9;
  for (let i = 0; i < CANYON_PTS.length - 1; i++) {
    const a = CANYON_PTS[i];
    const b = CANYON_PTS[i + 1];
    const res = distToSegment(x, z, a.x, a.z, b.x, b.z);
    if (res.d < minCd) minCd = res.d;
  }
  if (minCd < 82) {
    const u = minCd / 24;
    if (u < 1.35) {
      // Smooth concave chute with banking lip walls (~9 m tall walls).
      const trough = -10.5 * Math.exp(-u * u * 1.45);
      const lip = 6.5 * Math.exp(-Math.pow((minCd - 34) / 14, 2));
      h += trough + lip;
    } else {
      const fade = 1 - smooth(32, 82, minCd);
      h += 6.5 * Math.exp(-Math.pow((minCd - 34) / 14, 2)) * fade;
    }
  }

  // Smoothly flatten Base Village & Parking terrace.
  const dBase = Math.hypot(x - BASE_VILLAGE.x, z - BASE_VILLAGE.z);
  if (dBase < BASE_VILLAGE.blend) {
    const w = 1 - smoother(BASE_VILLAGE.radius, BASE_VILLAGE.blend, dBase);
    h = lerp(h, BASE_ALT, w);
  }

  // Smoothly flatten Mid-Mountain Gondola Hub terrace.
  const dMid = Math.hypot(x - MID_HUB.x, z - MID_HUB.z);
  if (dMid < MID_HUB.blend) {
    const w = 1 - smoother(MID_HUB.radius, MID_HUB.blend, dMid);
    h = lerp(h, MID_HUB_ALT, w);
  }

  // Small summit gondola station ledge.
  const dSum = Math.hypot(x - SUMMIT_STATION.x, z - SUMMIT_STATION.z);
  if (dSum < SUMMIT_STATION.blend) {
    const w = 1 - smoother(SUMMIT_STATION.radius, SUMMIT_STATION.blend, dSum);
    h = lerp(h, SUMMIT_PLAT_ALT, w);
  }

  // Small landmark/easter-egg shelf pads.
  for (let i = 0; i < SHELF_PADS.length; i++) {
    const p = SHELF_PADS[i];
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.blend) {
      const w = 1 - smoother(p.r, p.blend, d);
      h = lerp(h, p.alt, w);
    }
  }

  // Sheltered geothermal hot spring basin.
  const dHot = Math.hypot(x - HOT_SPRING.x, z - HOT_SPRING.z);
  if (dHot < HOT_SPRING.blend) {
    const rim = Math.exp(-Math.pow((dHot - 34) / 19, 2)) * 8.5;
    const w = 1 - smoother(HOT_SPRING.radius * 0.72, HOT_SPRING.blend, dHot);
    h = lerp(h, HOT_SPRING_ALT - 1.2 * (1 - smooth(0, 18, dHot)), w) + rim * (1 - smooth(65, 95, dHot));
  }

  // Frozen Mirror Lake flat ice basin.
  const lx = x - FROZEN_LAKE.x;
  const lz = z - FROZEN_LAKE.z;
  const cs = Math.cos(FROZEN_LAKE.rot);
  const sn = Math.sin(FROZEN_LAKE.rot);
  const rx = (lx * cs - lz * sn) / FROZEN_LAKE.rx;
  const rz = (lx * sn + lz * cs) / FROZEN_LAKE.rz;
  // Irregular shoreline wobble so the lake is never an ellipse.
  const lang = Math.atan2(rz, rx);
  const wobble = 1 + 0.14 * Math.sin(lang * 3 + 0.7) + 0.08 * Math.cos(lang * 5 - 1.1) + 0.06 * Math.sin(lang * 8);
  const ld = Math.hypot(rx, rz) / wobble;
  if (ld < 1.38) {
    const w = 1 - smoother(0.92, 1.38, ld);
    h = lerp(h, LAKE_ALT, w);
  }

  return h;
}

export function isOnLake(x, z) {
  const lx = x - FROZEN_LAKE.x;
  const lz = z - FROZEN_LAKE.z;
  const cs = Math.cos(FROZEN_LAKE.rot);
  const sn = Math.sin(FROZEN_LAKE.rot);
  const rx = (lx * cs - lz * sn) / FROZEN_LAKE.rx;
  const rz = (lx * sn + lz * cs) / FROZEN_LAKE.rz;
  const lang = Math.atan2(rz, rx);
  const wobble = 1 + 0.14 * Math.sin(lang * 3 + 0.7) + 0.08 * Math.cos(lang * 5 - 1.1) + 0.06 * Math.sin(lang * 8);
  return Math.hypot(rx, rz) / wobble < 0.94;
}

export function isOnParking(x, z) {
  return Math.abs(x - (BASE_VILLAGE.x + 28)) < 68 && Math.abs(z - (BASE_VILLAGE.z + 24)) < 58;
}

export function isInHotSpring(x, z) {
  return Math.hypot(x - HOT_SPRING.x, z - HOT_SPRING.z) < 17;
}

export function gradeAt(x, z, eps = 0.8) {
  const hx = (H(x + eps, z) - H(x - eps, z)) / (eps * 2);
  const hz = (H(x, z + eps) - H(x, z - eps)) / (eps * 2);
  const denom = 1 + hx * hx + hz * hz;
  return {
    hx,
    hz,
    gx: (-9.81 * hx) / denom,
    gz: (-9.81 * hz) / denom,
    g: 9.81 / Math.sqrt(denom),
    slope: Math.hypot(hx, hz),
  };
}

export function normalAt(x, z, eps = 1.2) {
  const hx = (H(x + eps, z) - H(x - eps, z)) / (eps * 2);
  const hz = (H(x, z + eps) - H(x, z - eps)) / (eps * 2);
  const len = Math.hypot(hx, 1, hz);
  return { x: -hx / len, y: 1 / len, z: -hz / len };
}

export function snowType(x, z, slopeHint) {
  if (isOnParking(x, z)) return '舗装路';
  if (isOnLake(x, z)) return '凍結湖';
  if (isInHotSpring(x, z)) return '秘湯の浅瀬';
  const y = H(x, z);
  const slope = slopeHint !== undefined ? slopeHint : Math.hypot(
    (H(x + 2, z) - H(x - 2, z)) * 0.25,
    (H(x, z + 2) - H(x, z - 2)) * 0.25
  );
  if (slope > 0.86) return '岩場';
  // High wind-scoured glacier patches on north/east faces.
  const n = fbm(x * 0.0014 + 4.4, z * 0.0014 - 1.9, 2);
  if (y > 3250 && (n > 0.24 || (z < -1200 && slope > 0.48 && n > 0.05))) return 'アイスバーン';
  if (y > 2150 && n < -0.06 && slope < 0.62) return '深雪';
  if (y < 2050 && slope < 0.44 && n < 0.08) return '深雪';
  return '圧雪';
}

// Gondola stations & network (Lower: Base -> Mid Hub, Upper: Mid Hub -> Summit).
export const GONDOLA_LINES = [
  {
    id: 'lower',
    name: '山麓ゴンドラ',
    ax: BASE_VILLAGE.x - 95,
    az: BASE_VILLAGE.z - 28,
    bx: MID_HUB.x - 26,
    bz: MID_HUB.z + 18,
    speed: 14,
    towerCount: 16,
    cabins: 14,
  },
  {
    id: 'upper',
    name: '山頂ゴンドラ',
    ax: MID_HUB.x + 26,
    az: MID_HUB.z - 16,
    bx: SUMMIT_STATION.x,
    bz: SUMMIT_STATION.z,
    speed: 14,
    towerCount: 14,
    cabins: 12,
  },
];

// Caves carved with real enterable 3D interiors & portal cutouts in Tier-0 terrain.
function buildCaveCurve(cfg) {
  const { id, name, ax, az, cx, cz, bx, bz, through, widthStart, widthMid, widthEnd, heightStart, heightMid, heightEnd, endChamber } = cfg;
  const ya = H(ax, az);
  const yb = through ? H(bx, bz) : ya - 14;
  // Smooth quadratic Bezier centerline.
  function point(t) {
    const mt = 1 - t;
    const x = mt * mt * ax + 2 * mt * t * cx + t * t * bx;
    const z = mt * mt * az + 2 * mt * t * cz + t * t * bz;
    const baseY = lerp(ya, yb, smooth(0, 1, t)) - Math.sin(t * Math.PI) * (through ? 5 : 2);
    return { x, y: baseY, z };
  }
  function tangent(t) {
    const p0 = point(Math.max(0, t - 0.005));
    const p1 = point(Math.min(1, t + 0.005));
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    return { x: dx / len, y: dy / len, z: dz / len };
  }
  function widthAt(t) {
    let w = t < 0.5 ? lerp(widthStart, widthMid, smooth(0, 0.5, t)) : lerp(widthMid, widthEnd, smooth(0.5, 1, t));
    if (endChamber && t > 0.62) {
      w += Math.sin(clamp((t - 0.62) / 0.34, 0, 1) * Math.PI) * 16;
    }
    return w;
  }
  function heightAt(t) {
    let h = t < 0.5 ? lerp(heightStart, heightMid, smooth(0, 0.5, t)) : lerp(heightMid, heightEnd, smooth(0.5, 1, t));
    if (endChamber && t > 0.62) {
      h += Math.sin(clamp((t - 0.62) / 0.34, 0, 1) * Math.PI) * 11;
    }
    return h;
  }
  // Pre-sample polyline for fast nearest-point lookup during skiing.
  const samples = [];
  const N = 64;
  let totalLen = 0;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = point(t);
    const tg = tangent(t);
    if (i > 0) totalLen += Math.hypot(p.x - samples[i - 1].x, p.z - samples[i - 1].z);
    samples.push({ t, ...p, tx: tg.x, ty: tg.y, tz: tg.z, s: totalLen, w: widthAt(t), h: heightAt(t) });
  }
  const ta = tangent(0);
  const tb = tangent(1);
  return {
    id,
    name,
    through,
    ax, az, ya,
    bx, bz, yb,
    cx, cz,
    startTan: ta,
    endTan: tb,
    length: totalLen,
    widthStart, widthMid, widthEnd,
    heightStart, heightMid, heightEnd,
    endChamber: !!endChamber,
    point,
    tangent,
    widthAt,
    heightAt,
    samples,
  };
}

export const CAVES = [
  // Azure Ice Through-Cave: real ski-through curved ice tunnel under the North Glacier Shoulder.
  buildCaveCurve({
    id: 'azure-cave',
    name: '青氷の貫通洞窟',
    ax: -490, az: -2310,
    cx: -720, cz: -2420,
    bx: -830, bz: -2600,
    through: true,
    widthStart: 9.5, widthMid: 13.5, widthEnd: 10.0,
    heightStart: 8.5, heightMid: 12.5, heightEnd: 9.0,
    endChamber: false,
  }),
  // Crystal Sanctuary Cave: deep secret dead-end cavern near West Twin Peak.
  buildCaveCurve({
    id: 'crystal-cave',
    name: '水晶の隠し洞窟',
    ax: -3580, az: 2120,
    cx: -3670, cz: 2040,
    bx: -3770, bz: 1960,
    through: false,
    widthStart: 9.0, widthMid: 11.5, widthEnd: 12.0,
    heightStart: 8.2, heightMid: 10.5, heightEnd: 11.5,
    endChamber: true,
  }),
];

// Check if terrain Tier-0 triangles should be omitted inside a cave portal doorway.
export function isCavePortalCutout(x, z) {
  for (let i = 0; i < CAVES.length; i++) {
    const c = CAVES[i];
    // Start portal disc pushed slightly into the cave along startTan so terrain surrounds the arch rim.
    const sx = c.ax + c.startTan.x * 5.2;
    const sz = c.az + c.startTan.z * 5.2;
    if (Math.hypot(x - sx, z - sz) < c.widthStart * 0.66) return true;
    if (c.through) {
      const ex = c.bx - c.endTan.x * 5.2;
      const ez = c.bz - c.endTan.z * 5.2;
      if (Math.hypot(x - ex, z - ez) < c.widthEnd * 0.66) return true;
    }
  }
  return false;
}

// Fast nearest-point projection onto a cave centerline (returns { cave, t, dist, side, p, tx, tz, halfW, ceil }).
export function queryCave(x, z) {
  for (let i = 0; i < CAVES.length; i++) {
    const c = CAVES[i];
    // Quick bounding reject.
    const midX = (c.ax + c.bx) * 0.5;
    const midZ = (c.az + c.bz) * 0.5;
    if (Math.hypot(x - midX, z - midZ) > c.length * 0.72 + 45) continue;
    let bestD = 1e9;
    let bestIdx = 0;
    for (let j = 0; j < c.samples.length; j++) {
      const sm = c.samples[j];
      const d = Math.hypot(x - sm.x, z - sm.z);
      if (d < bestD) {
        bestD = d;
        bestIdx = j;
      }
    }
    const sm = c.samples[bestIdx];
    // Horizontal signed lateral offset relative to cave tangent.
    const hLen = Math.hypot(sm.tx, sm.tz) || 1;
    const tx = sm.tx / hLen;
    const tz = sm.tz / hLen;
    const rx = -tz;
    const rz = tx;
    const relX = x - sm.x;
    const relZ = z - sm.z;
    const side = relX * rx + relZ * rz;
    const along = relX * tx + relZ * tz;
    // Allow seamless entry/exit within portal mouth range.
    const inStart = bestIdx === 0 && along < -1.5;
    const inEnd = bestIdx === c.samples.length - 1 && along > 1.5;
    if (Math.abs(side) < sm.w * 0.92 && !inStart && !inEnd) {
      return { cave: c, sample: sm, t: sm.t, side, tx, tz, rx, rz, halfW: sm.w * 0.85, ceil: sm.h };
    }
  }
  return null;
}

// Discoverable landmarks & easter eggs across the entire 15 km massif.
export const LANDMARKS = [
  {
    id: 'summit',
    name: '主峰・ガラシア頂',
    desc: '標高 5,600m の最頂部。巨大な山塊と雲海を一望する観測標識。',
    kind: 'peak',
    x: SUMMIT_POS.x,
    z: SUMMIT_POS.z,
    alt: Math.round(H(SUMMIT_POS.x, SUMMIT_POS.z)),
    discoverR: 55,
    spawnOffset: { x: 24, z: 22, heading: 2.55 },
  },
  {
    id: 'azure-cave',
    name: '青氷の貫通洞窟',
    desc: '北氷河の尾根をくり抜く全長約450mの氷のトンネル。光る結晶が天井を彩る。',
    kind: 'cave',
    x: CAVES[0].cx,
    z: CAVES[0].cz,
    alt: Math.round(CAVES[0].point(0.5).y),
    discoverR: 120,
    spawnOffset: { x: CAVES[0].ax - CAVES[0].cx - CAVES[0].startTan.x * 22, z: CAVES[0].az - CAVES[0].cz - CAVES[0].startTan.z * 22, heading: Math.atan2(CAVES[0].startTan.x, -CAVES[0].startTan.z) },
  },
  {
    id: 'crystal-cave',
    name: '水晶の隠し洞窟',
    desc: '西尖峰の岩壁に隠された秘密の地下空間。黄金のスキー板が祀られている。',
    kind: 'cave',
    x: CAVES[1].bx,
    z: CAVES[1].bz,
    alt: Math.round(CAVES[1].yb),
    discoverR: 70,
    spawnOffset: { x: CAVES[1].ax - CAVES[1].bx - CAVES[1].startTan.x * 24, z: CAVES[1].az - CAVES[1].bz - CAVES[1].startTan.z * 24, heading: Math.atan2(CAVES[1].startTan.x, -CAVES[1].startTan.z) },
  },
  {
    id: 'monolith',
    name: '黒曜石のモノリス',
    desc: '東峰へ続く稜線に屹立する謎の漆黒石柱。淡い紋様が脈動している。',
    kind: 'egg',
    x: 1620,
    z: -1680,
    alt: Math.round(H(1620, -1680)),
    discoverR: 60,
    spawnOffset: { x: -20, z: 20, heading: Math.atan2(20, 20) },
  },
  {
    id: 'shrine',
    name: '紅の雪中鳥居と社',
    desc: '東の太陽尾根に静かに佇む三連鳥居と小さな山の祠。',
    kind: 'egg',
    x: 5250,
    z: -240,
    alt: Math.round(H(5250, -240)),
    discoverR: 65,
    spawnOffset: { x: 4, z: 28, heading: Math.atan2(-4, 28) },
  },
  {
    id: 'ufo',
    name: '墜落した円盤',
    desc: '北西の峻険な岩斜面に滑落痕を残して半埋没した謎の飛翔体。',
    kind: 'egg',
    x: -4450,
    z: -3480,
    alt: Math.round(H(-4450, -3480)),
    discoverR: 70,
    spawnOffset: { x: 22, z: 20, heading: Math.atan2(-22, 20) },
  },
  {
    id: 'radar',
    name: '旧気象レーダー廃墟',
    desc: '西尖峰に遺された白いドームと折れたアンテナ。赤色灯が静かに明滅する。',
    kind: 'landmark',
    x: -4250,
    z: 1650,
    alt: Math.round(H(-4250, 1650)),
    discoverR: 65,
    spawnOffset: { x: 24, z: 18, heading: Math.atan2(-24, 18) },
  },
  {
    id: 'hotspring',
    name: '雲海の秘湯',
    desc: '南西のくぼ地から湧き出る湯けむりの温泉。凍てつく雪原のオアシス。',
    kind: 'egg',
    x: HOT_SPRING.x,
    z: HOT_SPRING.z,
    alt: Math.round(HOT_SPRING_ALT),
    discoverR: 58,
    spawnOffset: { x: 28, z: 22, heading: Math.atan2(-28, 22) },
  },
  {
    id: 'arch',
    name: '天然の氷石アーチ',
    desc: '斜面に架かる巨大な氷と岩の橋。下を滑り抜けることも跳ぶこともできる。',
    kind: 'landmark',
    x: -1450,
    z: 2780,
    alt: Math.round(H(-1450, 2780)),
    discoverR: 68,
    spawnOffset: { x: 18, z: -38, heading: Math.atan2(-18, -38) },
  },
  {
    id: 'canyon',
    name: '天然ハーフパイプ氷峡',
    desc: '南東斜面に刻まれたうねる氷雪の渓谷。壁から壁へカービングを楽しめる。',
    kind: 'landmark',
    x: CANYON_PTS[1].x,
    z: CANYON_PTS[1].z,
    alt: Math.round(H(CANYON_PTS[1].x, CANYON_PTS[1].z)),
    discoverR: 75,
    spawnOffset: { x: -16, z: -48, heading: Math.atan2(16, -48) },
  },
  {
    id: 'snowmen',
    name: '巨大雪だるま三兄弟',
    desc: '南西の開けた雪原にひっそり佇む高さ12mの雪だるまと子分たち。',
    kind: 'egg',
    x: -3620,
    z: 3560,
    alt: Math.round(H(-3620, 3560)),
    discoverR: 65,
    spawnOffset: { x: 22, z: 20, heading: Math.atan2(-22, 20) },
  },
  {
    id: 'cabin',
    name: '雪の廃キャビン',
    desc: '煙突から細く煙が立ちのぼる山中の三角屋根ロッジ。暖かな灯りが漏れる。',
    kind: 'landmark',
    x: 4180,
    z: 5120,
    alt: Math.round(H(4180, 5120)),
    discoverR: 60,
    spawnOffset: { x: -20, z: 16, heading: Math.atan2(20, 16) },
  },
  {
    id: 'lake',
    name: '凍結した鏡湖',
    desc: '北東麓に広がる不整形の氷湖。極上のアイススケーティング感覚が味わえる。',
    kind: 'landmark',
    x: FROZEN_LAKE.x,
    z: FROZEN_LAKE.z,
    alt: Math.round(LAKE_ALT),
    discoverR: 220,
    spawnOffset: { x: -180, z: 220, heading: Math.atan2(180, 220) },
  },
  {
    id: 'probe',
    name: '成層圏観測プローブ',
    desc: '東峰の高嶺に漂着した黄色い観測気球と通信機の残骸。',
    kind: 'egg',
    x: 3850,
    z: -2650,
    alt: Math.round(H(3850, -2650)),
    discoverR: 65,
    spawnOffset: { x: -20, z: 20, heading: Math.atan2(20, 20) },
  },
  {
    id: 'base',
    name: '山麓ビレッジ・駐車場',
    desc: '南東谷の拠点ロッジとアスファルト駐車場。ゴンドラで中腹・山頂へ戻れる。',
    kind: 'station',
    x: BASE_VILLAGE.x,
    z: BASE_VILLAGE.z,
    alt: Math.round(BASE_ALT),
    discoverR: 130,
    spawnOffset: { x: -12, z: 6, heading: -0.15 },
  },
];

// Fast ground color computation matching elevation, slope, aspect, ice, lake, and asphalt.
export function terrainColorRGB(x, z, y, slope, out) {
  if (isOnParking(x, z)) {
    out[0] = 0.24; out[1] = 0.27; out[2] = 0.30;
    return out;
  }
  if (isOnLake(x, z)) {
    const sheen = 0.04 * Math.sin(x * 0.015 + z * 0.011);
    out[0] = 0.44 + sheen; out[1] = 0.68 + sheen; out[2] = 0.80 + sheen;
    return out;
  }
  if (isInHotSpring(x, z)) {
    out[0] = 0.22; out[1] = 0.56; out[2] = 0.60;
    return out;
  }
  const n1 = fbm(x * 0.0014 + 4.4, z * 0.0014 - 1.9, 2);
  const micro = 0.96 + 0.04 * Math.sin(x * 0.08 + z * 0.06);
  // Base clean alpine snow.
  let r = 0.89 * micro;
  let g = 0.93 * micro;
  let b = 0.98 * micro;

  // Glacier blue ice tint on wind-scoured high faces.
  const iceMask = y > 3250 ? clamp((n1 - 0.16) * 4.5 + (z < -1200 && slope > 0.45 ? 0.45 : 0), 0, 1) : 0;
  if (iceMask > 0) {
    r = lerp(r, 0.56 * micro, iceMask * 0.85);
    g = lerp(g, 0.78 * micro, iceMask * 0.85);
    b = lerp(b, 0.92 * micro, iceMask * 0.85);
  }

  // Soft pale-blue shadow tone in deep powder bowls.
  const powMask = clamp((-n1 - 0.05) * 2.5, 0, 0.45) * (1 - clamp((slope - 0.5) * 3, 0, 1));
  r = lerp(r, 0.93, powMask);
  g = lerp(g, 0.96, powMask);
  b = lerp(b, 1.00, powMask);

  // Exposed granite cliff rock on steep faces & jagged high ridges.
  const rockStart = lerp(0.56, 0.48, smooth(2500, 5000, y));
  const rockMask = smooth(rockStart, rockStart + 0.34, slope + n1 * 0.11);
  if (rockMask > 0) {
    const strata = 0.82 + 0.18 * Math.sin(y * 0.18 + n1 * 5.0);
    const rr = 0.25 * strata;
    const rg = 0.28 * strata;
    const rb = 0.34 * strata;
    r = lerp(r, rr, rockMask * 0.92);
    g = lerp(g, rg, rockMask * 0.92);
    b = lerp(b, rb, rockMask * 0.92);
  }

  // Subalpine meadow / moss peeking through on lower sunny flat patches.
  if (y < 2350) {
    const lowMask = (1 - smooth(1500, 2350, y)) * smooth(0.28, 0.65, slope + 0.24) * clamp(n1 + 0.45, 0, 1);
    r = lerp(r, 0.26, lowMask * 0.52);
    g = lerp(g, 0.36, lowMask * 0.52);
    b = lerp(b, 0.30, lowMask * 0.52);
  }

  out[0] = clamp(r, 0, 1);
  out[1] = clamp(g, 0, 1);
  out[2] = clamp(b, 0, 1);
  return out;
}
