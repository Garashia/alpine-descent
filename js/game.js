import * as T from 'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js';
import {
  H,
  clamp,
  lerp,
  gradeAt,
  normalAt,
  snowType,
  isInsideMassif,
  queryCave,
  SUMMIT_POS,
  BASE_VILLAGE,
  MID_HUB,
  GONDOLA_LINES,
  CAVES,
  LANDMARKS,
} from './terrain.js';
import { createWorld } from './world.js';
import { buildLandmarks, gondolaPos } from './landmarks.js';
import { createTopoMap } from './map.js';

const $ = (id) => document.getElementById(id);
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

let renderer;
try {
  renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('error').style.display = 'grid';
  throw e;
}
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
$('game').appendChild(renderer.domElement);

const scene = new T.Scene();
const camera = new T.PerspectiveCamera(64, innerWidth / innerHeight, 0.4, 48000);

const world = createWorld(scene, renderer);
const landmarkSys = buildLandmarks(scene);
const topo = createTopoMap();

// ---------------------------------------------------------------------------
// Skier Character Mesh (facing -Z when heading = 0)
// ---------------------------------------------------------------------------
const skier = new T.Group();
const tilt = new T.Group();
skier.add(tilt);
scene.add(skier);

const jacketMat = new T.MeshStandardMaterial({ color: 0xe64a35, roughness: 0.65 });
const pantsMat = new T.MeshStandardMaterial({ color: 0x162b3d, roughness: 0.85 });
const helmetMat = new T.MeshStandardMaterial({ color: 0xf1f7fb, roughness: 0.35 });
const visorMat = new T.MeshStandardMaterial({ color: 0x164e68, metalness: 0.72, roughness: 0.18 });
const skiMat = new T.MeshStandardMaterial({ color: 0x1c3f58, roughness: 0.38, metalness: 0.25 });
const goldSkiMat = new T.MeshStandardMaterial({ color: 0xffd75e, metalness: 0.92, roughness: 0.14, emissive: 0x6b4700, emissiveIntensity: 0.35 });
const bootMat = new T.MeshStandardMaterial({ color: 0x263138, roughness: 0.9 });
const tipMat = new T.MeshStandardMaterial({ color: 0xd9384a });
const poleMat = new T.MeshStandardMaterial({ color: 0xeaf4fa });

function addPart(geo, mat, x, y, z, parent = tilt) {
  const o = new T.Mesh(geo, mat);
  o.position.set(x, y, z);
  o.castShadow = true;
  parent.add(o);
  return o;
}
function addLimb(a, b, r, mat) {
  const A = new T.Vector3(...a);
  const B = new T.Vector3(...b);
  const v = B.clone().sub(A);
  const mid = A.clone().add(B).multiplyScalar(0.5);
  const o = addPart(new T.CapsuleGeometry(r, Math.max(0.05, v.length() - 2 * r), 4, 8), mat, mid.x, mid.y, mid.z);
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
  return o;
}
const skis = [];
for (const s of [-1, 1]) {
  const sx = s * 0.21;
  const ski = addPart(new T.BoxGeometry(0.16, 0.065, 1.88), skiMat, sx, 0.035, -0.1);
  skis.push(ski);
  addPart(new T.BoxGeometry(0.17, 0.06, 0.34), tipMat, sx, 0.085, -0.88);
  addPart(new T.BoxGeometry(0.22, 0.22, 0.38), bootMat, sx, 0.18, 0.05);
  addLimb([sx, 0.28, 0.08], [s * 0.26, 0.67, -0.13], 0.13, pantsMat);
  addLimb([s * 0.26, 0.67, -0.13], [s * 0.16, 0.94, 0.09], 0.15, pantsMat);
  addLimb([s * 0.25, 1.38, -0.14], [s * 0.43, 1.09, -0.44], 0.1, jacketMat);
  addLimb([s * 0.43, 1.09, -0.44], [s * 0.51, 0.89, -0.62], 0.085, jacketMat);
  const hand = addPart(new T.SphereGeometry(0.1, 8, 8), bootMat, s * 0.51, 0.89, -0.62);
  void hand;
  addLimb([s * 0.51, 0.89, -0.62], [s * 0.65, -0.02, 0.26], 0.022, poleMat);
}
const torso = addPart(new T.SphereGeometry(1, 14, 10), jacketMat, 0, 1.19, -0.1);
torso.scale.set(0.32, 0.46, 0.23);
torso.rotation.x = 0.35;
const head = addPart(new T.SphereGeometry(0.23, 12, 10), helmetMat, 0, 1.64, -0.25);
void head;
const goggles = addPart(new T.SphereGeometry(1, 12, 8), visorMat, 0, 1.63, -0.41);
goggles.scale.set(0.19, 0.11, 0.12);
const pack = addPart(new T.BoxGeometry(0.36, 0.48, 0.18), new T.MeshStandardMaterial({ color: 0x243d4f }), 0, 1.24, 0.19);
void pack;

// ---------------------------------------------------------------------------
// Snow Spray, Ambient Snowfall & Ski Tracks
// ---------------------------------------------------------------------------
function makeSoftDotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(240,249,255,0.72)');
  grad.addColorStop(1, 'rgba(240,249,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}
const snowDotTex = makeSoftDotTexture();

const MAX_SPRAY = 620;
const spPos = new Float32Array(MAX_SPRAY * 3);
const spVel = new Float32Array(MAX_SPRAY * 3);
const spLife = new Float32Array(MAX_SPRAY);
let spIdx = 0;
const spGeo = new T.BufferGeometry();
spGeo.setAttribute('position', new T.BufferAttribute(spPos, 3).setUsage(T.DynamicDrawUsage));
const sprayPoints = new T.Points(
  spGeo,
  new T.PointsMaterial({ color: 0xf4fbff, map: snowDotTex, size: 0.48, transparent: true, opacity: 0.78, depthWrite: false })
);
sprayPoints.frustumCulled = false;
scene.add(sprayPoints);

const MAX_FLAKES = 700;
const flPos = new Float32Array(MAX_FLAKES * 3);
const flPhase = new Float32Array(MAX_FLAKES);
for (let i = 0; i < MAX_FLAKES; i++) {
  flPos[i * 3] = (Math.random() - 0.5) * 90;
  flPos[i * 3 + 1] = (Math.random() - 0.5) * 50;
  flPos[i * 3 + 2] = (Math.random() - 0.5) * 90;
  flPhase[i] = Math.random() * 100;
}
const flGeo = new T.BufferGeometry();
flGeo.setAttribute('position', new T.BufferAttribute(flPos, 3).setUsage(T.DynamicDrawUsage));
const snowFlakes = new T.Points(
  flGeo,
  new T.PointsMaterial({ color: 0xffffff, map: snowDotTex, size: 0.46, transparent: true, opacity: 0.72, depthWrite: false })
);
snowFlakes.frustumCulled = false;
scene.add(snowFlakes);

const MAX_TRACK = 5000;
const trPos = new Float32Array(MAX_TRACK * 6);
let trCount = 0;
let trAt = 0;
let lastTX = 0;
let lastTZ = 0;
const trGeo = new T.BufferGeometry();
trGeo.setAttribute('position', new T.BufferAttribute(trPos, 3).setUsage(T.DynamicDrawUsage));
trGeo.setDrawRange(0, 0);
const tracks = new T.LineSegments(
  trGeo,
  new T.LineBasicMaterial({ color: 0x6f8fa4, transparent: true, opacity: 0.54 })
);
tracks.frustumCulled = false;
scene.add(tracks);

function pushTrack(x, z, y, heading) {
  if (Math.hypot(x - lastTX, z - lastTZ) < 0.85) return;
  const rx = Math.cos(heading);
  const rz = Math.sin(heading);
  const y0 = activeCave ? activeCave.sample.y + 0.08 : H(lastTX, lastTZ) + 0.09;
  const y1 = y + 0.09;
  for (const off of [-0.21, 0.21]) {
    const k = trAt * 6;
    trPos.set([lastTX + rx * off, y0, lastTZ + rz * off, x + rx * off, y1, z + rz * off], k);
    trAt = (trAt + 1) % MAX_TRACK;
    trCount = Math.min(MAX_TRACK, trCount + 1);
  }
  trGeo.setDrawRange(0, trCount * 2);
  trGeo.attributes.position.needsUpdate = true;
  lastTX = x;
  lastTZ = z;
}

// ---------------------------------------------------------------------------
// State Variables
// ---------------------------------------------------------------------------
let state = 'menu'; // 'menu' | 'play' | 'lift' | 'pause' | 'map'
let prevState = 'play';
let mapOpen = false;
let px = SUMMIT_POS.x + 18;
let pz = SUMMIT_POS.z + 24;
let worldY = H(px, pz);
let vx = 0;
let vz = 0;
let vy = 0;
let speed = 0;
let heading = 2.68; // Facing South-East downhill from Summit toward clouds & ridges!
let turn = 0;
let air = 0;
let airborne = false;
let fallTime = 0;
let fallSpin = 0;
let fallRoll = 0;
let fallPitch = 0;
let crashes = 0;
let shock = 0;
let hasGear = true;
let hasGoldSkis = false;
let walkMode = false;
let cooldown = 0;
let edgeLoad = 0;
let steerPrev = 0;
let rideFall = false;
let totalDist = 0;
let maxSpeed = 0;
let elapsed = 0;
let activeCave = null;
let cameraMode = 0; // 0: 3RD, 1: 1ST, 2: WIDE
let spawnChoice = 'summit';

// Gondola ride state.
let rideLineIdx = 0;
let rideT = 0;
let rideDir = 1;
let rideFast = 1; // 1, 8, 24
let rideCabin = null;
const fallenGear = [];

// Discovery tracking.
const discovered = new Set();
let noticeTimer = 0;
const keys = {};

const camPos = new T.Vector3();
const camAim = new T.Vector3();
let camInit = false;

// ---------------------------------------------------------------------------
// Audio (procedural wind + cave echo tone + impact thud)
// ---------------------------------------------------------------------------
let audio = null;
let muted = false;
function initAudio() {
  if (audio) return;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const low = ac.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 380;
    const gain = ac.createGain();
    gain.gain.value = 0;
    src.connect(low).connect(gain).connect(ac.destination);
    src.start();
    audio = { ac, low, gain };
  } catch {}
}
function updateAudio() {
  if (!audio) return;
  const active = state === 'play' || state === 'lift';
  const windBase = state === 'lift' ? 0.02 : Math.min(0.16, (speed / 44) * 0.14);
  const altWind = activeCave ? 0.35 : 0.75 + clamp((worldY - 1500) / 4000, 0, 0.55);
  const val = active && !muted ? windBase * altWind * (0.6 + Math.min(1, Math.abs(edgeLoad)) * 0.4) : 0;
  audio.gain.gain.setTargetAtTime(val, audio.ac.currentTime, 0.14);
  const freq = activeCave ? 180 + speed * 14 : 210 + Math.min(48, speed) * 32;
  audio.low.frequency.setTargetAtTime(freq, audio.ac.currentTime, 0.12);
}
function impactSound(intensity = 0.25) {
  if (!audio || muted) return;
  const { ac } = audio;
  const buf = ac.createBuffer(1, Math.round(ac.sampleRate * 0.24), ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / d.length) * 6);
  const s = ac.createBufferSource();
  s.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 240;
  const g = ac.createGain();
  g.gain.value = intensity;
  s.connect(f).connect(g).connect(ac.destination);
  s.start();
}
function discoverSound() {
  if (!audio || muted) return;
  const { ac } = audio;
  const t = ac.currentTime;
  [523.25, 659.25, 783.99].forEach((freq, i) => {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t + i * 0.09);
    g.gain.setValueAtTime(0.001, t + i * 0.09);
    g.gain.linearRampToValueAtTime(0.08, t + i * 0.09 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.45);
    osc.connect(g).connect(ac.destination);
    osc.start(t + i * 0.09);
    osc.stop(t + i * 0.09 + 0.48);
  });
}

// ---------------------------------------------------------------------------
// Notices, Discovery & Teleport Helpers
// ---------------------------------------------------------------------------
function showNotice(text, sub = '', dur = 2.6) {
  const el = $('notice');
  el.innerHTML = sub ? `<b>${text}</b><small>${sub}</small>` : `<b>${text}</b>`;
  el.classList.add('on');
  noticeTimer = dur;
}

function teleportTo(tx, tz, targetHeading = null, label = '') {
  if (rideCabin) {
    scene.remove(rideCabin);
    rideCabin = null;
  }
  const safeX = clamp(tx, -17200, 17200);
  const safeZ = clamp(tz, -17200, 17200);
  px = safeX;
  pz = safeZ;
  activeCave = queryCave(px, pz);
  worldY = activeCave ? activeCave.sample.y : H(px, pz);
  vx = vz = vy = speed = air = 0;
  airborne = false;
  fallTime = fallRoll = fallPitch = 0;
  rideFall = false;
  walkMode = false;
  hasGear = true;
  cooldown = 0.8;
  // Auto-orient downhill if no heading given.
  if (targetHeading !== null) {
    heading = targetHeading;
  } else {
    const g = gradeAt(px, pz, 2);
    heading = Math.hypot(g.gx, g.gz) > 0.2 ? Math.atan2(g.gx, -g.gz) : 2.6;
  }
  lastTX = px;
  lastTZ = pz;
  trCount = trAt = 0;
  trGeo.setDrawRange(0, 0);
  world.updateTerrain(px, pz, true);
  world.updateProps(px, pz, true);
  camInit = false;
  if (label) showNotice(label, `標高 ${Math.round(worldY).toLocaleString('ja-JP')} m`);
}

function getSpawnCoords(choice) {
  if (choice === 'azure-cave') {
    const c = CAVES[0];
    return {
      x: c.ax - c.startTan.x * 22,
      z: c.az - c.startTan.z * 22,
      h: Math.atan2(c.startTan.x, -c.startTan.z),
      label: '青氷の貫通洞窟・入口',
    };
  }
  if (choice === 'mid') {
    return { x: MID_HUB.x - 16, z: MID_HUB.z + 32, h: 2.7, label: '中腹ハブ（2,782m）' };
  }
  if (choice === 'base') {
    return { x: BASE_VILLAGE.x + 10, z: BASE_VILLAGE.z - 12, h: 0, label: '山麓ビレッジ（駐車場）' };
  }
  return { x: SUMMIT_POS.x + 22, z: SUMMIT_POS.z + 24, h: 2.55, label: '主峰・ガラシア頂' };
}

function startRun(choice = spawnChoice) {
  initAudio();
  audio?.ac.resume();
  spawnChoice = choice;
  const sp = getSpawnCoords(choice);
  for (const fg of fallenGear) scene.remove(fg.o);
  fallenGear.length = 0;
  crashes = 0;
  totalDist = 0;
  maxSpeed = 0;
  elapsed = 0;
  teleportTo(sp.x, sp.z, sp.h, sp.label);
  state = 'play';
  mapOpen = false;
  $('mapModal').hidden = true;
  $('menu').hidden = true;
  clearKeys();
}

function clearKeys() {
  for (const k in keys) keys[k] = false;
}

function pauseToggle() {
  if (mapOpen) {
    toggleMap();
    return;
  }
  if (state === 'play' || state === 'lift') {
    prevState = state;
    state = 'pause';
    clearKeys();
    $('menuTitle').innerHTML = 'PAUSED<span>.</span>';
    $('menuDesc').textContent = '滑走を一時停止中。いつでも自由探索を再開できます。';
    $('start').textContent = '滑走を再開　→';
    $('spawnPicker').hidden = true;
    $('menu').hidden = false;
  } else if (state === 'pause') {
    state = prevState;
    $('menu').hidden = true;
  }
}

function toggleMap() {
  if (state === 'menu') return;
  mapOpen = !mapOpen;
  $('mapModal').hidden = !mapOpen;
  if (mapOpen) {
    prevState = state === 'pause' ? prevState : state;
    state = 'pause';
    clearKeys();
    renderLandmarkList();
    drawFullMap();
  } else {
    state = prevState;
  }
}

function cycleCam() {
  cameraMode = (cameraMode + 1) % 3;
  $('camname').textContent = ['3RD', '1ST', 'WIDE'][cameraMode];
}

function cycleLight() {
  const name = world.setLightPreset(world.getLightIndex() + 1);
  $('light').textContent = ['☀', '◐', '☾'][world.getLightIndex()];
  showNotice(`ライティング: ${name}`);
}

function toggleWalk() {
  if (state !== 'play' || fallTime > 0 || airborne || speed > 4.0) return;
  walkMode = !walkMode;
  vx = vz = 0;
  showNotice(walkMode ? '徒歩 / 横歩きモード' : '滑走モード');
}

function jump() {
  if (state === 'lift') {
    liftAction();
    return;
  }
  if (state === 'play' && !airborne && !fallTime && speed > 2.2) {
    const g = currentGrade();
    worldY = currentGroundY() + 0.05;
    vy = clamp(g.hx * vx + g.hz * vz + 4.4, -18, 5.2);
    airborne = true;
    air = 0.05;
    showNotice('JUMP', '', 0.9);
  }
}

// ---------------------------------------------------------------------------
// Gondola Actions (Lower: Base <-> Mid, Upper: Mid <-> Summit)
// ---------------------------------------------------------------------------
function liftAction() {
  if (state === 'lift') {
    if (rideT < 0.015 || rideT > 0.985) {
      exitLift(rideT > 0.5);
      return;
    }
    const lp = rideCabin.position.clone();
    scene.remove(rideCabin);
    rideCabin = null;
    state = 'play';
    px = lp.x + 2.2;
    pz = lp.z;
    worldY = lp.y - 0.8;
    air = Math.max(0, worldY - H(px, pz));
    airborne = true;
    vy = 0;
    vx = 1.6;
    vz = rideDir * 6.0;
    rideFall = true;
    shock = 0.7;
    showNotice('ゴンドラから飛び降りた！');
    return;
  }
  if (state !== 'play' || fallTime > 0 || airborne || speed > 4.5) return;
  const near = landmarkSys.getStationNear(px, pz);
  if (!near) return;
  rideLineIdx = near.lineIdx;
  rideDir = near.end === 'a' ? 1 : -1;
  rideT = near.end === 'a' ? 0 : 1;
  rideFast = 1;
  rideCabin = landmarkSys.makeCabin();
  const line = GONDOLA_LINES[rideLineIdx];
  rideCabin.position.copy(gondolaPos(line, rideT, rideDir === 1 ? -1 : 1));
  state = 'lift';
  vx = vz = speed = 0;
  hasGear = true;
  walkMode = false;
  showNotice(`${line.name} 乗車`, `${near.label} · Fで早送り`);
}

function exitLift(toB) {
  if (rideCabin) {
    scene.remove(rideCabin);
    rideCabin = null;
  }
  const line = GONDOLA_LINES[rideLineIdx];
  px = (toB ? line.bx : line.ax) + 9;
  pz = (toB ? line.bz : line.az) + 7;
  worldY = H(px, pz);
  vx = vz = vy = air = speed = 0;
  airborne = false;
  fallTime = 0;
  rideFall = false;
  hasGear = true;
  walkMode = true;
  state = 'play';
  showNotice(toB && rideLineIdx === 1 ? '山頂駅に到着' : !toB && rideLineIdx === 0 ? '山麓駅に到着' : '中腹ハブに到着');
}

function dropGear() {
  if (state !== 'lift' || !hasGear) return;
  hasGear = false;
  const g = new T.Group();
  for (const sx of [-0.22, 0.22]) {
    const sk = new T.Mesh(new T.BoxGeometry(0.18, 0.07, 1.9), hasGoldSkis ? goldSkiMat : skiMat);
    sk.position.x = sx;
    g.add(sk);
  }
  g.position.copy(rideCabin.position).add(new T.Vector3(1.8, -0.7, 0));
  scene.add(g);
  fallenGear.push({ o: g, vy: 0, vx: (Math.random() - 0.5) * 1.5, vz: rideDir * 4.5, landed: false });
  showNotice('用具を落とした！', '次の駅で再装着できます');
}

function cycleLiftSpeed() {
  if (state !== 'lift') return;
  rideFast = rideFast === 1 ? 8 : rideFast === 8 ? 24 : 1;
  showNotice(`ゴンドラ運転速度 ×${rideFast}`);
}

// ---------------------------------------------------------------------------
// Surface / Cave Height Helpers
// ---------------------------------------------------------------------------
function currentGroundY() {
  return activeCave ? activeCave.sample.y : H(px, pz);
}

function currentGrade() {
  if (activeCave) {
    const sm = activeCave.sample;
    const hLen = Math.hypot(sm.tx, sm.tz) || 1;
    const hx = (sm.ty / hLen) * (sm.tx / hLen);
    const hz = (sm.ty / hLen) * (sm.tz / hLen);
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
  return gradeAt(px, pz, 0.9);
}

function currentSurfaceName(slope) {
  if (activeCave) return activeCave.cave.id === 'azure-cave' ? '氷洞（アイスバーン）' : '水晶洞窟';
  return snowType(px, pz, slope);
}

// ---------------------------------------------------------------------------
// Collision & Crash
// ---------------------------------------------------------------------------
function crash(label, rest = 0.35) {
  if (fallTime > 0 || (cooldown > 0 && !rideFall)) return;
  crashes++;
  shock = 1.0;
  impactSound(0.28);
  fallTime = 2.6;
  fallSpin = (turn || Math.sign(vx) || 1) * (2.2 + Math.min(speed, 28) * 0.1);
  fallRoll = fallPitch = 0;
  vx *= rest;
  vz *= rest;
  rideFall = false;
  cooldown = 1.6;
  showNotice('転倒', label);
}

function circleHit(ax, az, bx, bz, o) {
  const dx = bx - ax;
  const dz = bz - az;
  const den = dx * dx + dz * dz;
  const t = den > 1e-7 ? clamp(((o.x - ax) * dx + (o.z - az) * dz) / den, 0, 1) : 0;
  return Math.hypot(ax + dx * t - o.x, az + dz * t - o.z) <= o.r + 0.42;
}

function boxHit(ax, az, bx, bz, o) {
  let lo = 0;
  let hi = 1;
  for (const [a, b, c, w] of [
    [ax, bx, o.x, o.hw + 0.42],
    [az, bz, o.z, o.hd + 0.42],
  ]) {
    const d = b - a;
    if (Math.abs(d) < 1e-7) {
      if (Math.abs(a - c) > w) return false;
    } else {
      const p = (c - w - a) / d;
      const q = (c + w - a) / d;
      lo = Math.max(lo, Math.min(p, q));
      hi = Math.min(hi, Math.max(p, q));
      if (lo > hi) return false;
    }
  }
  return true;
}

function checkObstacles(ax, az) {
  if (activeCave || cooldown > 0 || fallTime > 0 || air > 2.4 || speed < 2.2) return;
  const lists = [landmarkSys.staticObstacles, world.activeObstacles];
  for (const list of lists) {
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (Math.abs(o.x - px) > 18 + speed * 0.08 || Math.abs(o.z - pz) > 18 + speed * 0.08) continue;
      if (o.r ? circleHit(ax, az, px, pz, o) : boxHit(ax, az, px, pz, o)) {
        px = ax;
        pz = az;
        worldY = currentGroundY() + air;
        crash(o.type, o.ret);
        vx *= -0.25;
        vz *= -0.25;
        return;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 360° Open-World Freeride Ski Physics
// ---------------------------------------------------------------------------
function down(...codes) {
  return codes.some((c) => keys[c]);
}

function spawnSpray(dt, surface) {
  const density = surface === '深雪' ? 1.9 : surface === '舗装路' || surface === '秘湯の浅瀬' ? 0.06 : 1.0;
  let cnt = Math.floor((speed * 0.52 + Math.abs(turn) * speed * 2.2 + Math.abs(edgeLoad) * speed * 0.25 + (fallTime > 0 ? speed * 2.5 : 0)) * dt * density);
  if (Math.random() < 0.36 * density) cnt++;
  const fx = Math.sin(heading);
  const fz = -Math.cos(heading);
  for (let i = 0; i < cnt; i++) {
    const idx = spIdx++ % MAX_SPRAY;
    const k = idx * 3;
    spLife[idx] = 0.32 + Math.random() * 0.72;
    spPos[k] = px + (Math.random() - 0.5) * 0.9 - fx * 0.4;
    spPos[k + 1] = worldY + 0.14 + Math.random() * 0.2;
    spPos[k + 2] = pz + (Math.random() - 0.5) * 0.9 - fz * 0.4;
    spVel[k] = (Math.random() - 0.5) * 4.5 - fx * speed * 0.22 + vx * 0.18;
    spVel[k + 1] = 1.1 + Math.random() * 3.0;
    spVel[k + 2] = (Math.random() - 0.5) * 4.5 - fz * speed * 0.22 + vz * 0.18;
  }
}

function skiStep(dt) {
  const steer = (down('ArrowRight', 'KeyD') ? 1 : 0) - (down('ArrowLeft', 'KeyA') ? 1 : 0);
  const tuck = down('ArrowUp', 'KeyW');
  const brake = down('ArrowDown', 'KeyS');

  activeCave = queryCave(px, pz);
  const g = currentGrade();
  const ground0 = currentGroundY();
  const oldX = px;
  const oldZ = pz;
  const oldSpeed = Math.hypot(vx, vz);
  const motion = oldSpeed > 0.18 ? Math.atan2(vx, -vz) : heading;
  const surface = currentSurfaceName(g.slope);
  const ice = surface === 'アイスバーン' || surface === '凍結湖' || surface === '氷洞（アイスバーン）';
  const powder = surface === '深雪';
  const rock = surface === '岩場';
  const road = surface === '舗装路' || surface === '秘湯の浅瀬';

  cooldown = Math.max(0, cooldown - dt);
  turn = lerp(turn, steer, 1 - Math.exp(-dt * (airborne ? 2.2 : 5.6)));

  if (fallTime > 0) {
    fallTime -= dt;
    const fric = road ? 7.2 : powder ? 6.0 : 4.4;
    vx += g.gx * dt;
    vz += g.gz * dt;
    const m = Math.hypot(vx, vz);
    const sc = m > 0.001 ? Math.max(0, 1 - (fric * dt) / m) : 0;
    vx *= sc;
    vz *= sc;
    fallRoll += fallSpin * dt;
    fallPitch += fallSpin * 0.65 * dt;
    fallSpin *= Math.exp(-dt * 1.1);
    edgeLoad = 0;
    if (fallTime <= 0) {
      fallTime = fallRoll = fallPitch = 0;
      if (Math.hypot(vx, vz) < 1.5) vx = vz = 0;
      cooldown = 2.0;
      walkMode = true;
      showNotice('立ち上がった', 'Wで再滑走');
    }
  } else if (airborne) {
    heading = wrapAngle(heading + turn * dt * 1.0);
    const q = (tuck ? 0.0015 : 0.0036) * oldSpeed;
    vx -= vx * q * dt;
    vz -= vz * q * dt;
    vy -= 9.81 * dt;
    worldY += vy * dt;
    edgeLoad = 0;
    if (activeCave) {
      const ceilY = activeCave.sample.y + activeCave.ceil - 1.5;
      if (worldY > ceilY) {
        worldY = ceilY;
        vy = Math.min(0, vy);
      }
    }
  } else if (walkMode || !hasGear) {
    // True 360° heading-relative walk/skate!
    if (steer !== 0) heading = wrapAngle(heading + steer * dt * 2.15);
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    const dir = (tuck ? 1 : 0) - (brake ? 1 : 0);
    const targetSpeed = dir * (hasGear ? 5.6 : 3.2);
    if (dir !== 0) {
      vx = lerp(vx, fx * targetSpeed, 1 - Math.exp(-dt * 6));
      vz = lerp(vz, fz * targetSpeed, 1 - Math.exp(-dt * 6));
      // Smoothly transition into carving when pushing downhill on skis!
      if (hasGear && dir > 0 && Math.hypot(g.gx, g.gz) > 1.85 && (g.gx * fx + g.gz * fz) > 1.1) {
        walkMode = false;
      }
    } else {
      vx *= Math.exp(-dt * 7);
      vz *= Math.exp(-dt * 7);
    }
    edgeLoad = 0;
  } else {
    const edgeAng = Math.abs(turn) * (brake ? 0.92 : 0.7);
    const grip = ice ? 0.46 : powder ? 0.85 : rock ? 0.65 : road ? 0.92 : 1.18;
    const sidecut = 16.5 * Math.max(0.28, Math.cos(edgeAng));
    const yawRate = clamp(oldSpeed / sidecut, 0.24, 1.9) * Math.abs(turn);
    let steerTarget =
      steer !== 0
        ? heading + Math.sign(turn) * yawRate * dt
        : heading + wrapAngle(motion - heading) * Math.min(1, dt * 2.2);
    if (brake && oldSpeed > 1.6) {
      const bDir = steer || Math.sign(wrapAngle(heading - motion)) || 1;
      steerTarget = heading + wrapAngle(motion + bDir * 1.24 - heading) * Math.min(1, dt * 4.2);
    }
    heading = wrapAngle(steerTarget);
    if (oldSpeed < 2.2 && Math.abs(steer) > 0) heading = wrapAngle(heading + steer * dt * 1.15);

    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = Math.sin(heading);

    const forward = vx * fx + vz * fz;
    const side = vx * rx + vz * rz;
    const sideGrip = grip * g.g;
    const rawLat = -side * (brake ? 4.8 : 5.6);
    const maxLat = sideGrip * (0.68 + Math.abs(turn) * 0.52 + (brake ? 0.3 : 0));
    const lateral = clamp(rawLat, -maxLat, maxLat);

    const longMu = road ? 0.22 : rock ? 0.14 : powder ? 0.092 : ice ? 0.022 : 0.032;
    const fricMag = Math.min(Math.abs(forward) / dt, g.g * (longMu + (brake ? 0.16 : 0))) * Math.sign(forward);
    const drag = (tuck ? 0.0019 : 0.0042) * oldSpeed * (1 + (powder ? 0.14 : 0));

    // Pole push acceleration on flats or low speed.
    let push = 0;
    if (tuck && !brake && oldSpeed < 10) push = 3.2 * (1 - oldSpeed / 10);

    vx += (g.gx + rx * lateral - fx * fricMag + fx * push - vx * drag) * dt;
    vz += (g.gz + rz * lateral - fz * fricMag + fz * push - vz * drag) * dt;
    edgeLoad = lateral / g.g;

    if (brake && Math.hypot(vx, vz) < 1.25 && Math.hypot(g.gx, g.gz) < 2.4) {
      vx = vz = 0;
      walkMode = true;
    }

    // Catching an edge violently on hardpack at high speed.
    if (
      cooldown <= 0 &&
      oldSpeed > 24 &&
      Math.abs(side) > 9.5 &&
      Math.abs(edgeLoad) > 0.78 &&
      Math.sign(steer) !== Math.sign(steerPrev) &&
      Math.abs(steerPrev) > 0.6 &&
      Math.abs(steer) > 0.6 &&
      !ice
    ) {
      crash('逆エッジ', 0.62);
    }
    if (steer !== 0) steerPrev = steer;

    // Terrain crest airborne break sampled over a realistic ski-stride span.
    if (!fallTime && !activeCave && oldSpeed > 15) {
      const ux = vx / oldSpeed;
      const uz = vz / oldSpeed;
      const span = clamp(oldSpeed * 0.11, 2.5, 5.5);
      const hPrev = H(px - ux * span, pz - uz * span);
      const hAhead = H(px + ux * span, pz + uz * span);
      const curv = ((hAhead + hPrev - 2 * ground0) / (span * span)) * (oldSpeed * oldSpeed);
      if (curv < -26) {
        airborne = true;
        vy = Math.min(2.2, g.hx * vx + g.hz * vz);
        worldY = ground0 + 0.04;
        air = 0.04;
        showNotice('AIRBORNE', '', 0.85);
      }
    }
  }

  // Max terminal speed (~158 km/h = 44 m/s).
  const vel = Math.hypot(vx, vz);
  if (vel > 44) {
    vx *= 44 / vel;
    vz *= 44 / vel;
  }

  px += vx * dt;
  pz += vz * dt;

  // Cave containment walls & dead-end back wall.
  activeCave = queryCave(px, pz);
  if (activeCave) {
    const { cave, sample, side, rx, rz, tx, tz, halfW, t } = activeCave;
    const maxS = halfW - 1.4;
    if (Math.abs(side) > maxS) {
      const sgn = Math.sign(side);
      const corr = Math.abs(side) - maxS;
      px -= rx * sgn * corr;
      pz -= rz * sgn * corr;
      const vn = vx * rx + vz * rz;
      if (vn * sgn > 0) {
        vx -= rx * vn * 1.45;
        vz -= rz * vn * 1.45;
      }
    }
    if (!cave.through && t > 0.94) {
      const vt = vx * tx + vz * tz;
      if (vt > 0) {
        vx -= tx * vt * 1.3;
        vz -= tz * vt * 1.3;
      }
      px = lerp(px, sample.x, 0.2);
      pz = lerp(pz, sample.z, 0.2);
    }
  }

  // Irregular mountain perimeter check (~11-19 km radius).
  if (!isInsideMassif(px, pz, 260)) {
    const ang = Math.atan2(pz, px);
    px -= Math.cos(ang) * 4;
    pz -= Math.sin(ang) * 4;
    vx *= -0.25;
    vz *= -0.25;
    if (cooldown <= 0) {
      cooldown = 1.6;
      showNotice('山域境界付近', '内側の雪山へ戻りましょう');
    }
  }

  const ground1 = currentGroundY();
  speed = Math.hypot(vx, vz);

  if (airborne) {
    if (worldY <= ground1 && vy < (ground1 - ground0) / dt) {
      const impact = (ground1 - ground0) / dt - vy;
      const diff = Math.abs(wrapAngle(heading - Math.atan2(vx, -vz)));
      airborne = false;
      air = 0;
      worldY = ground1;
      vy = 0;
      lastTX = px;
      lastTZ = pz;
      if (impact > 12.5 || rideFall || (impact > 7.5 && diff > 1.05)) {
        crash(rideFall ? 'ゴンドラからの落下' : '着地失敗', 0.3);
      } else {
        vx *= 0.95;
        vz *= 0.95;
        if (impact > 3.2) showNotice('LANDING', '', 0.85);
      }
    } else {
      air = Math.max(0, worldY - ground1);
    }
  } else {
    air = 0;
    worldY = ground1;
    vy = 0;
    if (speed > 0.7) {
      if (!walkMode && hasGear) pushTrack(px, pz, worldY, heading);
      spawnSpray(dt, surface);
    }
  }

  checkObstacles(oldX, oldZ);

  const stepDist = Math.hypot(px - oldX, pz - oldZ);
  totalDist += stepDist;
  const fullSpeed = Math.hypot(speed, airborne ? vy : g.hx * vx + g.hz * vz) * 3.6;
  maxSpeed = Math.max(maxSpeed, fullSpeed);
  elapsed += dt;

  // Check landmark & Easter egg discoveries!
  for (let i = 0; i < LANDMARKS.length; i++) {
    const lm = LANDMARKS[i];
    if (discovered.has(lm.id)) continue;
    const d = Math.hypot(px - lm.x, pz - lm.z);
    if (d < lm.discoverR) {
      discovered.add(lm.id);
      discoverSound();
      showNotice(`発見: ${lm.name}`, `${lm.desc} (${discovered.size}/${LANDMARKS.length})`, 4.2);
    }
  }

  // Secret Golden Skis pickup inside Crystal Sanctuary Cave!
  if (!hasGoldSkis && activeCave && activeCave.cave.id === 'crystal-cave' && activeCave.t > 0.78) {
    hasGoldSkis = true;
    for (const sk of skis) sk.material = goldSkiMat;
    discoverSound();
    showNotice('黄金のスキー板を入手！', '水晶の隠し洞窟の秘宝を装備した', 4.5);
  }
}

function physics(dt) {
  const n = Math.min(8, Math.ceil(dt / 0.008333));
  const step = dt / n;
  for (let i = 0; i < n; i++) skiStep(step);
}

function rideStep(dt) {
  const line = GONDOLA_LINES[rideLineIdx];
  const len = Math.hypot(line.bx - line.ax, line.bz - line.az);
  rideT = clamp(rideT + (rideDir * line.speed * dt * rideFast) / len, 0, 1);
  const p = gondolaPos(line, rideT, rideDir === 1 ? -1 : 1);
  rideCabin.position.copy(p);
  px = p.x;
  pz = p.z;
  worldY = p.y - 0.85;
  air = Math.max(0, worldY - H(px, pz));
  speed = line.speed * rideFast;
  heading = Math.atan2((line.bx - line.ax) * rideDir, -(line.bz - line.az) * rideDir);
  if ((rideDir === 1 && rideT >= 1) || (rideDir === -1 && rideT <= 0)) exitLift(rideDir === 1);
}

// ---------------------------------------------------------------------------
// HUD, Compass & Topographic Maps
// ---------------------------------------------------------------------------
const miniCanvas = $('minimap');
const miniCtx = miniCanvas.getContext('2d');
const fullCanvas = $('fullmap');
const fullCtx = fullCanvas.getContext('2d');
let mapTick = 0;

const CARDINALS = [
  { deg: 0, lbl: 'N' },
  { deg: 45, lbl: 'NE' },
  { deg: 90, lbl: 'E' },
  { deg: 135, lbl: 'SE' },
  { deg: 180, lbl: 'S' },
  { deg: 225, lbl: 'SW' },
  { deg: 270, lbl: 'W' },
  { deg: 315, lbl: 'NW' },
];

function updateHUD() {
  const g = currentGrade();
  const vert = airborne ? vy : g.hx * vx + g.hz * vz;
  const kmh = Math.round((state === 'lift' ? speed : Math.hypot(speed, vert)) * 3.6);
  $('speed').textContent = kmh;
  $('altitude').textContent = Math.round(worldY).toLocaleString('ja-JP') + ' m';
  $('distance').textContent = (totalDist / 1000).toFixed(2) + ' km';
  $('foundCount').textContent = `${discovered.size} / ${LANDMARKS.length}`;
  $('surface').textContent = state === 'lift' ? 'GONDOLA' : currentSurfaceName(g.slope);
  $('grade').textContent = `勾配 ${Math.round(Math.atan(g.slope) * (180 / Math.PI))}°`;
  $('falls').textContent = `転倒 ${crashes}`;

  // Compass heading tape.
  const deg = (((heading * 180) / Math.PI) % 360 + 360) % 360;
  let closestDir = CARDINALS[0];
  let best = 999;
  for (const c of CARDINALS) {
    const d = Math.abs((((deg - c.deg) + 540) % 360) - 180);
    if (d < best) {
      best = d;
      closestDir = c;
    }
  }
  $('compass').textContent = `${closestDir.lbl} ${String(Math.round(deg)).padStart(3, '0')}°`;

  // Nearest landmark distance hint (shows within 2.5 km so the huge mountain always feels guided).
  let nearLm = null;
  let nearD = 2500;
  for (const lm of LANDMARKS) {
    const d = Math.hypot(px - lm.x, pz - lm.z);
    if (d < nearD) {
      nearD = d;
      nearLm = lm;
    }
  }
  $('nearHint').textContent = nearLm
    ? `${discovered.has(nearLm.id) ? nearLm.name : '未発見スポット'} · ${Math.round(nearD)}m`
    : activeCave
    ? activeCave.cave.name
    : 'フリーライド';

  // Contextual actions.
  const near = landmarkSys.getStationNear(px, pz);
  $('board').hidden = !(state === 'lift' || (state === 'play' && near && speed < 4.5 && !fallTime && !airborne));
  $('board').textContent = state === 'lift' ? 'E · ゴンドラ降車' : `E · ${near?.label || 'ゴンドラ乗車'}`;
  $('dropgear').hidden = state !== 'lift' || !hasGear;
  $('fastlift').hidden = state !== 'lift';
  $('fastlift').textContent = `F · 速度 ×${rideFast}`;
  $('walk').hidden = !(state === 'play' && speed < 4.0 && !fallTime && !airborne);
  $('walk').textContent = walkMode ? 'X · 滑走へ' : 'X · 徒歩';
}

function drawFullMap() {
  topo.drawOverlay(fullCtx, fullCanvas.width, fullCanvas.height, px, pz, heading, discovered, true);
}

function renderLandmarkList() {
  const ul = $('landmarkList');
  ul.innerHTML = '';
  for (const lm of LANDMARKS) {
    const found = discovered.has(lm.id);
    const li = document.createElement('button');
    li.className = 'lm-item' + (found ? ' found' : '');
    const icon = lm.kind === 'cave' ? '◈' : lm.kind === 'egg' ? '★' : lm.kind === 'peak' ? '▲' : '●';
    li.innerHTML = `<span>${icon} ${found ? lm.name : `${lm.name}（未発見）`}</span><small>${lm.alt.toLocaleString('ja-JP')} m</small>`;
    li.title = lm.desc;
    li.onclick = () => {
      const sp = lm.spawnOffset || { x: 20, z: 20, heading: null };
      teleportTo(lm.x + sp.x, lm.z + sp.z, sp.heading ?? null, lm.name);
      toggleMap();
    };
    ul.appendChild(li);
  }
}

fullCanvas.addEventListener('click', (e) => {
  const rect = fullCanvas.getBoundingClientRect();
  const u = ((e.clientX - rect.left) / rect.width) * fullCanvas.width;
  const v = ((e.clientY - rect.top) / rect.height) * fullCanvas.height;
  const { x, z } = topo.canvasToWorld(u, v, fullCanvas.width, fullCanvas.height);
  if (!isInsideMassif(x, z, 280)) {
    showNotice('山域境界の外です', '山塊の内側をクリックしてください');
    return;
  }
  teleportTo(x, z, null, 'マップドロップイン');
  toggleMap();
});

// ---------------------------------------------------------------------------
// Wire UI & Keyboard Events
// ---------------------------------------------------------------------------
$('start').onclick = () => {
  if (state === 'pause' && !mapOpen) pauseToggle();
  else startRun(spawnChoice);
};
$('pause').onclick = pauseToggle;
$('cam').onclick = cycleCam;
$('light').onclick = cycleLight;
$('reset').onclick = () => startRun('summit');
$('maptoggle').onclick = toggleMap;
$('mapbox').onclick = toggleMap;
$('closeMap').onclick = toggleMap;
$('board').onclick = liftAction;
$('dropgear').onclick = dropGear;
$('fastlift').onclick = cycleLiftSpeed;
$('walk').onclick = toggleWalk;
$('sound').onclick = () => {
  muted = !muted;
  if (!muted) {
    initAudio();
    audio?.ac.resume();
  }
  $('sound').textContent = muted ? '🔇' : '🔊';
};

document.querySelectorAll('[data-spawn]').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('[data-spawn]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    spawnChoice = btn.dataset.spawn;
    const sp = getSpawnCoords(spawnChoice);
    teleportTo(sp.x, sp.z, sp.h);
  };
});

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!e.repeat) {
    if (e.code === 'Escape') pauseToggle();
    if (e.code === 'KeyC') cycleCam();
    if (e.code === 'KeyL') cycleLight();
    if (e.code === 'KeyR') startRun('summit');
    if (e.code === 'KeyE') liftAction();
    if (e.code === 'KeyG') dropGear();
    if (e.code === 'KeyF') cycleLiftSpeed();
    if (e.code === 'KeyX') toggleWalk();
    if (e.code === 'KeyM') toggleMap();
    if (e.code === 'Space') jump();
  }
  keys[e.code] = true;
});
addEventListener('keyup', (e) => {
  keys[e.code] = false;
});
addEventListener('blur', () => {
  clearKeys();
});

document.querySelectorAll('[data-key]').forEach((b) => {
  const k = b.dataset.key;
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId);
    keys[k] = true;
    if (k === 'Space') jump();
  };
  b.onpointerup = b.onpointercancel = () => {
    keys[k] = false;
  };
});

// Speed lines canvas effect.
const fx = $('speedfx');
const fxc = fx.getContext('2d');
let fxW = 0;
let fxH = 0;
function drawSpeedFx(dt) {
  if (fxW !== innerWidth || fxH !== innerHeight) {
    fxW = fx.width = innerWidth;
    fxH = fx.height = innerHeight;
  }
  fxc.clearRect(0, 0, fxW, fxH);
  const power = state === 'play' ? clamp((speed - 20) / 28, 0, 1) : 0;
  fx.style.opacity = power;
  if (power > 0.02) {
    const cx = fxW * 0.5;
    const cy = fxH * 0.5;
    fxc.lineWidth = 1.2;
    for (let i = 0; i < 42; i++) {
      const a = i * 2.399 + Math.sin(i * 9) * 0.12;
      const ds = (elapsed * (0.48 + power * 0.6) + i * 0.17) % 1;
      const r = 0.42 + ds * 0.6;
      const dx = Math.cos(a) * fxW * 0.62;
      const dy = Math.sin(a) * fxH * 0.62;
      fxc.strokeStyle = `rgba(240,251,255,${power * (0.12 + ds * 0.16)})`;
      fxc.beginPath();
      fxc.moveTo(cx + dx * r, cy + dy * r);
      fxc.lineTo(cx + dx * (r + 0.075 * power), cy + dy * (r + 0.075 * power));
      fxc.stroke();
    }
  }
  shock = Math.max(0, shock - dt * 1.9);
  $('crashfx').style.opacity = shock * 0.65;
}

// ---------------------------------------------------------------------------
// Main Render Loop
// ---------------------------------------------------------------------------
const clock = new T.Clock();
let simTime = 0;
teleportTo(px, pz, heading);

// Pre-warm initial frame camera overlooking the vast 5,600 m massif!
$('start').disabled = false;
$('start').textContent = '滑走スタート　→';

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());

  if (state === 'play') physics(dt);
  else if (state === 'lift') rideStep(dt);

  if (state !== 'pause') {
    simTime += dt;
    landmarkSys.update(dt, simTime);
    for (const fg of fallenGear) {
      if (fg.landed) continue;
      fg.vy -= 9.81 * dt;
      fg.o.position.x += fg.vx * dt;
      fg.o.position.y += fg.vy * dt;
      fg.o.position.z += fg.vz * dt;
      fg.o.rotation.x += dt * 3;
      fg.o.rotation.z += dt * 2;
      const gy = H(fg.o.position.x, fg.o.position.z);
      if (fg.o.position.y < gy + 0.12) {
        fg.o.position.y = gy + 0.12;
        fg.landed = true;
      }
    }
  }

  // Keep clipmap terrain & dynamic forest chunks centered on player.
  world.updateTerrain(px, pz, false);
  world.updateProps(px, pz, false);

  // Position skier mesh aligned to local terrain normal.
  const y = worldY;
  skier.position.set(px, y + (fallTime > 0 ? 0.34 : 0.05), pz);
  const nObj = activeCave ? { x: 0, y: 1, z: 0 } : normalAt(px, pz, 1.4);
  const qNorm = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(nObj.x, nObj.y, nObj.z));
  skier.quaternion.copy(qNorm).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -heading));

  if (fallTime > 0) {
    tilt.rotation.set(fallPitch, 0, fallRoll);
    tilt.position.y = 0.28;
  } else {
    tilt.position.y = 0;
    tilt.rotation.z = lerp(tilt.rotation.z, -clamp(edgeLoad, -1.25, 1.25) * 0.44, dt * 6);
    tilt.rotation.x = lerp(tilt.rotation.x, down('KeyW', 'ArrowUp') && !walkMode ? 0.3 : airborne ? -0.14 : 0, dt * 5);
    tilt.rotation.y = 0;
  }
  for (const sk of skis) sk.visible = hasGear;
  skier.visible = (cameraMode !== 1 || fallTime > 0) && state !== 'lift';

  // Camera tracking (clamped safely above ground and below cave ceiling).
  const visAngle = speed > 2.6 && state === 'play' && !walkMode ? Math.atan2(vx, -vz) : heading;
  const fx = Math.sin(visAngle);
  const fz = -Math.cos(visAngle);
  let targetP = new T.Vector3();
  let targetA = new T.Vector3();

  if (state === 'menu') {
    const orbit = simTime * 0.08 + 0.65;
    const rad = activeCave ? 24 : 58;
    targetP.set(px + Math.sin(orbit) * rad, y + (activeCave ? 6 : 20), pz + Math.cos(orbit) * rad);
    targetA.set(px - Math.sin(orbit) * 40, y - 10, pz - Math.cos(orbit) * 40);
  } else if (state === 'lift') {
    const lp = rideCabin.position;
    targetP.set(lp.x + 11, lp.y + 4.5, lp.z + (rideDir === 1 ? 12 : -12));
    targetA.set(lp.x, lp.y - 1.5, lp.z + (rideDir === 1 ? -18 : 18));
  } else if (cameraMode === 1 && !fallTime) {
    targetP.set(px, y + 1.72, pz);
    targetA.set(px + fx * 30, (activeCave ? y + 1.6 : H(px + fx * 30, pz + fz * 30)) + 1.2 + air * 0.2, pz + fz * 30);
  } else {
    const follow = fallTime > 0 ? 8.5 : cameraMode === 0 ? 8.8 : 16.5;
    const height = fallTime > 0 ? 3.8 : cameraMode === 0 ? 3.6 : 7.8;
    targetP.set(px - fx * follow, y + height, pz - fz * follow);
    const lookAhead = 24;
    const ax = px + fx * lookAhead;
    const az = pz + fz * lookAhead;
    const lookY = activeCave ? y + 1.8 : H(ax, az) + 1.6 + air * 0.2;
    targetA.set(ax, lookY, az);
  }

  if (!activeCave) {
    targetP.y = Math.max(targetP.y, H(targetP.x, targetP.z) + 0.85);
  } else {
    const ceilMax = activeCave.sample.y + activeCave.ceil - 1.4;
    targetP.y = clamp(targetP.y, activeCave.sample.y + 0.9, ceilMax);
  }

  if (!camInit) {
    camPos.copy(targetP);
    camAim.copy(targetA);
    camInit = true;
  }
  camPos.lerp(targetP, 1 - Math.exp(-dt * (cameraMode === 1 ? 14 : 6.2)));
  camAim.lerp(targetA, 1 - Math.exp(-dt * 6.4));
  if (!activeCave) {
    camPos.y = Math.max(camPos.y, H(camPos.x, camPos.z) + 0.55);
  }

  camera.position.copy(camPos);
  if (shock > 0) {
    camera.position.x += Math.sin(elapsed * 64) * shock * 0.14;
    camera.position.y += Math.cos(elapsed * 52) * shock * 0.14;
  }
  camera.lookAt(camAim);
  if (state === 'play' && cameraMode === 1) camera.rotateZ(clamp(edgeLoad, -1, 1) * 0.1);
  camera.fov = lerp(camera.fov, 64 + clamp(speed, 0, 50) * 0.5, dt * 3);
  camera.updateProjectionMatrix();

  // Dynamic sky, cloud sea, fog & shadows!
  world.updateAtmosphere(dt, camera.position, y, !!activeCave, simTime);

  // Update snow spray particles.
  for (let i = 0; i < MAX_SPRAY; i++) {
    const k = i * 3;
    if (spLife[i] > 0) {
      spLife[i] -= dt;
      spVel[k + 1] -= dt * 4.4;
      spPos[k] += spVel[k] * dt;
      spPos[k + 1] += spVel[k + 1] * dt;
      spPos[k + 2] += spVel[k + 2] * dt;
    } else {
      spPos[k + 1] = -9999;
    }
  }
  spGeo.attributes.position.needsUpdate = true;

  // Ambient snowfall floating gently around camera (hidden inside caves).
  snowFlakes.visible = !activeCave;
  if (!activeCave) {
    const windX = 2.8 + clamp((y - 2000) / 3600, 0, 1) * 5.2;
    const fallY = 3.2;
    for (let i = 0; i < MAX_FLAKES; i++) {
      const k = i * 3;
      flPos[k] += (windX + Math.sin(simTime + flPhase[i]) * 0.9) * dt;
      flPos[k + 1] -= fallY * dt;
      flPos[k + 2] += Math.cos(simTime * 0.8 + flPhase[i]) * 0.9 * dt;
      // Wrap inside a 90×50×90 box centered on camera.
      while (flPos[k] - camera.position.x > 45) flPos[k] -= 90;
      while (flPos[k] - camera.position.x < -45) flPos[k] += 90;
      while (flPos[k + 1] - camera.position.y > 25) flPos[k + 1] -= 50;
      while (flPos[k + 1] - camera.position.y < -25) flPos[k + 1] += 50;
      while (flPos[k + 2] - camera.position.z > 45) flPos[k + 2] -= 90;
      while (flPos[k + 2] - camera.position.z < -45) flPos[k + 2] += 90;
    }
    flGeo.attributes.position.needsUpdate = true;
  }

  if (noticeTimer > 0 && (noticeTimer -= dt) <= 0) $('notice').classList.remove('on');

  mapTick -= dt;
  if (mapTick <= 0) {
    mapTick = 0.16;
    if (!$('mapbox').hidden) {
      topo.drawOverlay(miniCtx, miniCanvas.width, miniCanvas.height, px, pz, heading, discovered, false);
    }
    if (mapOpen) drawFullMap();
  }

  updateHUD();
  updateAudio();
  drawSpeedFx(dt);
  renderer.render(scene, camera);
}

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// Expose quick debug hook for automated browser inspection.
window.__alpine = {
  teleportTo,
  startRun,
  cycleLight,
  toggleMap,
  setCameraMode: (m) => { cameraMode = m; $('camname').textContent = ['3RD', '1ST', 'WIDE'][m]; },
  getState: () => ({ px, pz, worldY, heading, speed, state, activeCave: activeCave?.cave.id || null, discovered: discovered.size, light: world.getLightPresetName() }),
  LANDMARKS,
};

frame();
