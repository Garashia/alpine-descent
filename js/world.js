import * as T from 'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js';
import {
  H,
  clamp,
  lerp,
  smooth,
  CLOUD_SEA_ALT,
  BASE_VILLAGE,
  MID_HUB,
  SUMMIT_STATION,
  HOT_SPRING,
  GONDOLA_LINES,
  LANDMARKS,
  CAVES,
  isOnLake,
  isOnParking,
  isInHotSpring,
  isCavePortalCutout,
  terrainColorRGB,
  fbm,
} from './terrain.js';

// Lighting / time-of-day presets cycled via 'L'.
export const LIGHT_PRESETS = [
  {
    name: '昼（アルプス晴天）',
    zenith: new T.Color(0x164a8c),
    horizon: new T.Color(0xcce3f2),
    fog: new T.Color(0xc3dceb),
    sunColor: new T.Color(0xfff1d6),
    sunIntensity: 2.55,
    sunDir: new T.Vector3(-0.56, 0.62, -0.55).normalize(),
    hemiSky: new T.Color(0xdcf0ff),
    hemiGround: new T.Color(0x7d96aa),
    hemiIntensity: 1.55,
    exposure: 1.08,
    starAlpha: 0.0,
    auroraAlpha: 0.0,
    cloudColor: new T.Color(0xf2f8fd),
    cloudOpacity: 0.56,
    fogScale: 1.0,
  },
  {
    name: '夕方（モルゲンロート）',
    zenith: new T.Color(0x1d3566),
    horizon: new T.Color(0xf2b587),
    fog: new T.Color(0xe6be9e),
    sunColor: new T.Color(0xffbe7d),
    sunIntensity: 2.85,
    sunDir: new T.Vector3(-0.84, 0.25, 0.48).normalize(),
    hemiSky: new T.Color(0xffd9ba),
    hemiGround: new T.Color(0x4a5772),
    hemiIntensity: 1.25,
    exposure: 1.06,
    starAlpha: 0.22,
    auroraAlpha: 0.0,
    cloudColor: new T.Color(0xffdfc4),
    cloudOpacity: 0.54,
    fogScale: 1.12,
  },
  {
    name: '薄暮（オーロラ）',
    zenith: new T.Color(0x061028),
    horizon: new T.Color(0x284e73),
    fog: new T.Color(0x1c3652),
    sunColor: new T.Color(0x88bfff),
    sunIntensity: 0.95,
    sunDir: new T.Vector3(0.45, 0.42, -0.78).normalize(),
    hemiSky: new T.Color(0x4d739e),
    hemiGround: new T.Color(0x1c2b3d),
    hemiIntensity: 0.85,
    exposure: 1.14,
    starAlpha: 1.0,
    auroraAlpha: 0.88,
    cloudColor: new T.Color(0x3a5b7a),
    cloudOpacity: 0.44,
    fogScale: 1.05,
  },
];

// Deterministic hash for forest/boulder cell population.
function cellRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createSnowTexture(renderer) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#e8eff5';
  g.fillRect(0, 0, 256, 256);
  const rand = cellRng(104729);
  // Subtle windswept sastrugi streaks + fine crystalline snow grain.
  for (let i = 0; i < 42; i++) {
    const y = rand() * 256;
    const h = 4 + rand() * 14;
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(205,220,235,0)');
    grad.addColorStop(0.5, 'rgba(205,220,235,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, y, 256, h);
  }
  for (let i = 0; i < 16000; i++) {
    const v = 200 + Math.floor(rand() * 55);
    const a = rand() > 0.92 ? 0.55 : 0.24;
    g.fillStyle = `rgba(${v},${Math.min(255, v + 3)},${Math.min(255, v + 7)},${a})`;
    g.fillRect(rand() * 256, rand() * 256, 1 + rand() * 1.4, 1 + rand() * 1.4);
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function createCloudTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 512);
  const rand = cellRng(314159);
  for (let i = 0; i < 240; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 26 + rand() * 78;
    for (const ox of [-512, 0, 512]) {
      for (const oy of [-512, 0, 512]) {
        const px = x + ox;
        const py = y + oy;
        if (px < -r || px > 512 + r || py < -r || py > 512 + r) continue;
        const gr = g.createRadialGradient(px, py, r * 0.08, px, py, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.22)');
        gr.addColorStop(0.55, 'rgba(235,244,252,0.10)');
        gr.addColorStop(1, 'rgba(220,235,248,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(px, py, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

export function createWorld(scene, renderer) {
  // 1. Atmospheric Sky Dome with sun glow, altitude deepening, stars, and aurora.
  const skyUniforms = {
    uZenith: { value: LIGHT_PRESETS[0].zenith.clone() },
    uHorizon: { value: LIGHT_PRESETS[0].horizon.clone() },
    uSunDir: { value: LIGHT_PRESETS[0].sunDir.clone() },
    uSunColor: { value: LIGHT_PRESETS[0].sunColor.clone() },
    uTime: { value: 0 },
    uStars: { value: 0 },
    uAurora: { value: 0 },
  };
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uSunDir, uSunColor;
      uniform float uTime, uStars, uAurora;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        float grad = pow(h, 0.52);
        vec3 col = mix(uHorizon, uZenith, grad);
        // Subtle lower-hemisphere ground bounce so diving from 5600m feels coherent.
        if (d.y < 0.0) col = mix(uHorizon, uHorizon * 0.62 + vec3(0.06, 0.09, 0.14), clamp(-d.y * 3.0, 0.0, 1.0));
        // Sun glow & crisp disk.
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, 10.0) * 0.22 + pow(sd, 220.0) * 1.15);
        // High-altitude stars in twilight or extreme elevation.
        if (uStars > 0.01 && d.y > 0.05) {
          vec2 uv = d.xz / (d.y + 0.35) * 120.0;
          vec2 cell = floor(uv);
          float st = hash(cell);
          if (st > 0.992) {
            vec2 f = fract(uv) - 0.5;
            float dist = length(f);
            float tw = 0.65 + 0.35 * sin(uTime * 2.5 + st * 90.0);
            col += vec3(0.88, 0.94, 1.0) * smoothstep(0.28, 0.0, dist) * uStars * tw * smoothstep(0.05, 0.38, d.y);
          }
        }
        // Subtle northern aurora shimmer during Twilight mode.
        if (uAurora > 0.01 && d.y > 0.08 && d.z < 0.35) {
          float wave = sin(d.x * 7.5 + uTime * 0.28 + sin(d.z * 5.0 - uTime * 0.18) * 1.8);
          float ribbon = smoothstep(0.76, 0.98, 1.0 - abs(d.y - 0.34 - wave * 0.08));
          float veil = smoothstep(0.12, 0.36, d.y) * smoothstep(0.72, 0.28, d.y) * smoothstep(0.35, -0.45, d.z);
          vec3 aCol = mix(vec3(0.12, 0.92, 0.68), vec3(0.35, 0.62, 0.98), clamp((d.y - 0.22) * 3.0, 0.0, 1.0));
          col += aCol * ribbon * veil * uAurora * (0.45 + 0.2 * sin(d.x * 24.0 - uTime * 0.9));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new T.Mesh(new T.SphereGeometry(46000, 32, 20), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  // Lights.
  const hemi = new T.HemisphereLight(LIGHT_PRESETS[0].hemiSky, LIGHT_PRESETS[0].hemiGround, LIGHT_PRESETS[0].hemiIntensity);
  scene.add(hemi);

  const sun = new T.DirectionalLight(LIGHT_PRESETS[0].sunColor, LIGHT_PRESETS[0].sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 480 });
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.09;
  scene.add(sun, sun.target);

  // Soft cool fill opposite the sun so shadowed cliff faces still show blue alpine depth.
  const fillLight = new T.DirectionalLight(0x88bae6, 0.55);
  fillLight.position.set(1, 0.35, 0.8);
  scene.add(fillLight);

  scene.fog = new T.FogExp2(LIGHT_PRESETS[0].fog.getHex(), 0.000082);

  // 2. Seamless 9-Tier Nested Clipmap Terrain (~53 km span, 4 m detail near skier!).
  const snowTex = createSnowTexture(renderer);
  const terrainMat = new T.MeshStandardMaterial({
    vertexColors: true,
    map: snowTex,
    roughness: 0.92,
    metalness: 0.02,
  });

  // Grid sizes are even so outer boundary always aligns with parent tier's 2x cell size.
  const TIER_DEFS = [
    { step: 4, N: 48, staticCenter: false },    // ±96 m
    { step: 8, N: 48, staticCenter: false },    // ±192 m
    { step: 16, N: 48, staticCenter: false },   // ±384 m
    { step: 32, N: 48, staticCenter: false },   // ±768 m
    { step: 64, N: 48, staticCenter: false },   // ±1,536 m
    { step: 128, N: 48, staticCenter: false },  // ±3,072 m
    { step: 256, N: 48, staticCenter: false },  // ±6,144 m
    { step: 512, N: 48, staticCenter: false },  // ±12,288 m
    { step: 1024, N: 52, staticCenter: true },  // ±26,624 m (entire 30 km massif + far ranges!)
  ];

  const rgbTmp = [0, 0, 0];
  const tiers = TIER_DEFS.map((def, idx) => {
    const W = def.N + 1;
    const count = W * W;
    const geo = new T.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const nrm = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const rawY = new Float32Array(count);
    const idxArr = new Uint32Array(def.N * def.N * 6);
    geo.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('normal', new T.BufferAttribute(nrm, 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('color', new T.BufferAttribute(col, 3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2).setUsage(T.DynamicDrawUsage));
    geo.setIndex(new T.BufferAttribute(idxArr, 1).setUsage(T.DynamicDrawUsage));
    const mesh = new T.Mesh(geo, terrainMat);
    mesh.receiveShadow = idx <= 2;
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return {
      idx,
      step: def.step,
      N: def.N,
      W,
      half: (def.N / 2) * def.step,
      staticCenter: def.staticCenter,
      cx: NaN,
      cz: NaN,
      minX: 0,
      maxX: 0,
      minZ: 0,
      maxZ: 0,
      geo,
      pos,
      nrm,
      col,
      uv,
      rawY,
      idxArr,
      mesh,
    };
  });

  // Evaluate heights + world-space UVs + vertex colors + T-junction seam stitch.
  function rebuildTierVertices(tier) {
    const { step, N, W, half, pos, nrm, col, uv, rawY } = tier;
    const minX = tier.cx - half;
    const minZ = tier.cz - half;
    tier.minX = minX;
    tier.maxX = tier.cx + half;
    tier.minZ = minZ;
    tier.maxZ = tier.cz + half;

    // 1. Sample raw elevation grid once per vertex.
    for (let iz = 0; iz <= N; iz++) {
      const z = minZ + iz * step;
      const row = iz * W;
      for (let ix = 0; ix <= N; ix++) {
        const x = minX + ix * step;
        const k = row + ix;
        const y = H(x, z);
        rawY[k] = y;
        const k3 = k * 3;
        pos[k3] = x;
        pos[k3 + 1] = y;
        pos[k3 + 2] = z;
        const k2 = k * 2;
        uv[k2] = x * 0.025;
        uv[k2 + 1] = z * 0.025;
      }
    }

    // 2. Stitch odd border vertices onto linear midpoint of outer tier edges (zero T-junction cracks!).
    if (tier.idx < tiers.length - 1) {
      for (let ix = 1; ix < N; ix += 2) {
        pos[ix * 3 + 1] = 0.5 * (rawY[ix - 1] + rawY[ix + 1]);
        const bRow = N * W + ix;
        pos[bRow * 3 + 1] = 0.5 * (rawY[bRow - 1] + rawY[bRow + 1]);
      }
      for (let iz = 1; iz < N; iz += 2) {
        const lRow = iz * W;
        pos[lRow * 3 + 1] = 0.5 * (rawY[(iz - 1) * W] + rawY[(iz + 1) * W]);
        const rRow = iz * W + N;
        pos[rRow * 3 + 1] = 0.5 * (rawY[(iz - 1) * W + N] + rawY[(iz + 1) * W + N]);
      }
    }

    // 3. Analytical finite-difference normals + terrain colors (reuses rawY, zero extra H() calls!).
    const inv2s = 1 / (step * 2);
    for (let iz = 0; iz <= N; iz++) {
      const z0 = Math.max(0, iz - 1);
      const z1 = Math.min(N, iz + 1);
      const dSpanZ = (z1 - z0) * step;
      const z = minZ + iz * step;
      for (let ix = 0; ix <= N; ix++) {
        const x0 = Math.max(0, ix - 1);
        const x1 = Math.min(N, ix + 1);
        const dSpanX = (x1 - x0) * step;
        const k = iz * W + ix;
        const hx = (rawY[iz * W + x1] - rawY[iz * W + x0]) / dSpanX;
        const hz = (rawY[z1 * W + ix] - rawY[z0 * W + ix]) / dSpanZ;
        const invL = 1 / Math.hypot(hx, 1, hz);
        const k3 = k * 3;
        nrm[k3] = -hx * invL;
        nrm[k3 + 1] = invL;
        nrm[k3 + 2] = -hz * invL;

        const slope = Math.hypot(hx, hz);
        terrainColorRGB(minX + ix * step, z, rawY[k], slope, rgbTmp);
        col[k3] = rgbTmp[0];
        col[k3 + 1] = rgbTmp[1];
        col[k3 + 2] = rgbTmp[2];
      }
    }
    void inv2s;

    tier.geo.attributes.position.needsUpdate = true;
    tier.geo.attributes.normal.needsUpdate = true;
    tier.geo.attributes.color.needsUpdate = true;
    tier.geo.attributes.uv.needsUpdate = true;
  }

  function rebuildTierIndices(tier) {
    const { step, N, W, minX, minZ, idxArr, idx } = tier;
    const inner = idx > 0 ? tiers[idx - 1] : null;
    const checkCave = idx === 0 && (
      Math.hypot(tier.cx - CAVES[0].ax, tier.cz - CAVES[0].az) < 160 ||
      Math.hypot(tier.cx - CAVES[0].bx, tier.cz - CAVES[0].bz) < 160 ||
      Math.hypot(tier.cx - CAVES[1].ax, tier.cz - CAVES[1].az) < 160
    );
    let ptr = 0;
    for (let iz = 0; iz < N; iz++) {
      const qz = minZ + (iz + 0.5) * step;
      const row = iz * W;
      for (let ix = 0; ix < N; ix++) {
        const qx = minX + (ix + 0.5) * step;
        if (inner && qx > inner.minX && qx < inner.maxX && qz > inner.minZ && qz < inner.maxZ) {
          continue;
        }
        if (checkCave && isCavePortalCutout(qx, qz)) {
          continue;
        }
        const a = row + ix;
        const b = a + 1;
        const c = a + W;
        const d = c + 1;
        idxArr[ptr++] = a;
        idxArr[ptr++] = c;
        idxArr[ptr++] = b;
        idxArr[ptr++] = b;
        idxArr[ptr++] = c;
        idxArr[ptr++] = d;
      }
    }
    tier.geo.setDrawRange(0, ptr);
    tier.geo.index.needsUpdate = true;
  }

  function updateTerrain(px, pz, force = false) {
    const changed = new Array(tiers.length).fill(false);
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      const snap = t.step * 2;
      const nx = t.staticCenter ? 0 : Math.round(px / snap) * snap;
      const nz = t.staticCenter ? 0 : Math.round(pz / snap) * snap;
      if (force || nx !== t.cx || nz !== t.cz) {
        t.cx = nx;
        t.cz = nz;
        rebuildTierVertices(t);
        changed[i] = true;
      }
    }
    for (let i = 0; i < tiers.length; i++) {
      if (changed[i] || (i > 0 && changed[i - 1])) {
        rebuildTierIndices(tiers[i]);
      }
    }
  }

  // 3. Billowing Cloud Sea Layer wrapping around mid-mountain (~2,040 m).
  const cloudTex = createCloudTexture();
  const cloudGeo = new T.PlaneGeometry(38000, 38000, 28, 28);
  cloudGeo.rotateX(-Math.PI / 2);
  // Subtle undulating relief so the cloud sea looks volumetric from summit vistas.
  const cPos = cloudGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const cx = cPos.getX(i);
    const cz = cPos.getZ(i);
    cPos.setY(i, Math.sin(cx * 0.0005) * 45 + Math.cos(cz * 0.0006) * 40);
  }
  const cloudMat = new T.MeshBasicMaterial({
    map: cloudTex,
    color: LIGHT_PRESETS[0].cloudColor.clone(),
    transparent: true,
    opacity: LIGHT_PRESETS[0].cloudOpacity,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const cloudLayer1 = new T.Mesh(cloudGeo, cloudMat);
  cloudLayer1.position.y = CLOUD_SEA_ALT;
  scene.add(cloudLayer1);
  const cloudLayer2 = new T.Mesh(cloudGeo, cloudMat.clone());
  cloudLayer2.position.y = CLOUD_SEA_ALT - 150;
  cloudLayer2.rotation.y = 0.7;
  cloudLayer2.material.opacity = 0.34;
  scene.add(cloudLayer2);

  // 4. Chunk-Recycled Dynamic Alpine Forest & Granite Boulders.
  const MAX_TREES = 1600;
  const MAX_ROCKS = 420;
  const matWood = new T.MeshStandardMaterial({ color: 0x4f3e32, roughness: 1 });
  const matPine = new T.MeshStandardMaterial({ color: 0x1f4543, roughness: 0.96 });
  const matSnowCap = new T.MeshStandardMaterial({ color: 0xe6eff6, roughness: 0.88 });
  const matBoulder = new T.MeshStandardMaterial({ color: 0x5c6773, roughness: 0.96 });

  const trunkMesh = new T.InstancedMesh(new T.CylinderGeometry(0.18, 0.34, 1, 6), matWood, MAX_TREES);
  const needle1Mesh = new T.InstancedMesh(new T.ConeGeometry(1, 1, 7), matPine, MAX_TREES);
  const needle2Mesh = new T.InstancedMesh(new T.ConeGeometry(1, 1, 7), matPine, MAX_TREES);
  const cap1Mesh = new T.InstancedMesh(new T.ConeGeometry(1, 1, 7), matSnowCap, MAX_TREES);
  const cap2Mesh = new T.InstancedMesh(new T.ConeGeometry(1, 1, 7), matSnowCap, MAX_TREES);
  const rockMesh = new T.InstancedMesh(new T.DodecahedronGeometry(1, 0), matBoulder, MAX_ROCKS);

  for (const m of [trunkMesh, needle1Mesh, needle2Mesh, cap1Mesh, cap2Mesh, rockMesh]) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.count = 0;
    scene.add(m);
  }

  // Exclusion zones so trees never spawn inside parking, stations, landmarks, or gondola corridor.
  function nearCorridorOrSpot(x, z, treeCheck) {
    if (isOnParking(x, z) || isOnLake(x, z) || isInHotSpring(x, z)) return true;
    if (Math.hypot(x - BASE_VILLAGE.x, z - BASE_VILLAGE.z) < (treeCheck ? 115 : 85)) return true;
    if (Math.hypot(x - MID_HUB.x, z - MID_HUB.z) < 58) return true;
    if (Math.hypot(x - SUMMIT_STATION.x, z - SUMMIT_STATION.z) < 35) return true;
    if (Math.hypot(x - HOT_SPRING.x, z - HOT_SPRING.z) < 42) return true;
    for (let i = 0; i < LANDMARKS.length; i++) {
      const lm = LANDMARKS[i];
      if (Math.hypot(x - lm.x, z - lm.z) < (lm.kind === 'cave' ? 38 : 34)) return true;
    }
    for (let i = 0; i < GONDOLA_LINES.length; i++) {
      const l = GONDOLA_LINES[i];
      const dx = l.bx - l.ax;
      const dz = l.bz - l.az;
      const len2 = dx * dx + dz * dz;
      const t = clamp(((x - l.ax) * dx + (z - l.az) * dz) / len2, 0, 1);
      if (Math.hypot(x - (l.ax + dx * t), z - (l.az + dz * t)) < 18) return true;
    }
    return false;
  }

  const CELL = 220;
  const RANGE = 5; // ±1,100 m dense trees & boulders streaming dynamically anywhere on 30 km mountain!
  let lastCellX = NaN;
  let lastCellZ = NaN;
  const tmpObj = new T.Object3D();
  const activeObstacles = [];

  function updateProps(px, pz, force = false) {
    const cx = Math.floor(px / CELL);
    const cz = Math.floor(pz / CELL);
    if (!force && cx === lastCellX && cz === lastCellZ) return;
    lastCellX = cx;
    lastCellZ = cz;

    let tIdx = 0;
    let rIdx = 0;
    activeObstacles.length = 0;

    // Sort cells closest first so inner rings always win the instance budget.
    const cells = [];
    for (let dz = -RANGE; dz <= RANGE; dz++) {
      for (let dx = -RANGE; dx <= RANGE; dx++) {
        cells.push({ gx: cx + dx, gz: cz + dz, d2: dx * dx + dz * dz });
      }
    }
    cells.sort((a, b) => a.d2 - b.d2);

    for (let ci = 0; ci < cells.length; ci++) {
      const { gx, gz, d2 } = cells[ci];
      const seed = (Math.imul(gx, 73856093) ^ Math.imul(gz, 19349663) ^ 99123) >>> 0;
      const rand = cellRng(seed);
      const baseX = gx * CELL;
      const baseZ = gz * CELL;

      // Trees (timberline up to ~2,720 m).
      if (tIdx < MAX_TREES) {
        const tries = d2 <= 4 ? 22 : d2 <= 12 ? 14 : 8;
        for (let k = 0; k < tries && tIdx < MAX_TREES; k++) {
          const x = baseX + rand() * CELL;
          const z = baseZ + rand() * CELL;
          const y = H(x, z);
          if (y > 2720 || y < 1050) continue;
          const density = fbm(x * 0.0021 + 2.3, z * 0.0021 - 5.1, 2);
          if (density < -0.18) continue;
          const slope = Math.hypot(
            (H(x + 2, z) - H(x - 2, z)) * 0.25,
            (H(x, z + 2) - H(x, z - 2)) * 0.25
          );
          if (slope > 0.62) continue;
          if (nearCorridorOrSpot(x, z, true)) continue;

          const h = (7 + rand() * 11) * (1 - smooth(2200, 2720, y) * 0.35);
          const rot = rand() * Math.PI * 2;
          tmpObj.position.set(x, y + h * 0.22, z);
          tmpObj.rotation.set(0, rot, 0);
          tmpObj.scale.set(h * 0.12, h * 0.48, h * 0.12);
          tmpObj.updateMatrix();
          trunkMesh.setMatrixAt(tIdx, tmpObj.matrix);

          tmpObj.position.set(x, y + h * 0.50, z);
          tmpObj.scale.set(h * 0.24, h * 0.54, h * 0.24);
          tmpObj.updateMatrix();
          needle1Mesh.setMatrixAt(tIdx, tmpObj.matrix);

          tmpObj.position.set(x, y + h * 0.80, z);
          tmpObj.scale.set(h * 0.16, h * 0.44, h * 0.16);
          tmpObj.updateMatrix();
          needle2Mesh.setMatrixAt(tIdx, tmpObj.matrix);

          tmpObj.position.set(x, y + h * 0.61, z);
          tmpObj.scale.set(h * 0.19, h * 0.28, h * 0.19);
          tmpObj.updateMatrix();
          cap1Mesh.setMatrixAt(tIdx, tmpObj.matrix);

          tmpObj.position.set(x, y + h * 0.90, z);
          tmpObj.scale.set(h * 0.12, h * 0.24, h * 0.12);
          tmpObj.updateMatrix();
          cap2Mesh.setMatrixAt(tIdx, tmpObj.matrix);

          if (d2 <= 4) {
            activeObstacles.push({ x, z, r: 0.72 + h * 0.025, type: '樹木への衝突', ret: 0.18 });
          }
          tIdx++;
        }
      }

      // Alpine granite boulders (higher up & steeper shoulders).
      if (rIdx < MAX_ROCKS && d2 <= 16) {
        const tries = d2 <= 4 ? 5 : 2;
        for (let k = 0; k < tries && rIdx < MAX_ROCKS; k++) {
          const x = baseX + rand() * CELL;
          const z = baseZ + rand() * CELL;
          const y = H(x, z);
          if (y < 1400) continue;
          const n = fbm(x * 0.003 - 1.2, z * 0.003 + 4.8, 2);
          if (n < 0.08) continue;
          if (nearCorridorOrSpot(x, z, false)) continue;
          const rad = 1.4 + rand() * 3.8;
          tmpObj.position.set(x, y + rad * 0.22, z);
          tmpObj.rotation.set(rand() * 3, rand() * 6, rand() * 3);
          tmpObj.scale.set(rad * (0.85 + rand() * 0.45), rad * (0.55 + rand() * 0.35), rad * (0.8 + rand() * 0.4));
          tmpObj.updateMatrix();
          rockMesh.setMatrixAt(rIdx, tmpObj.matrix);
          if (d2 <= 4) {
            activeObstacles.push({ x, z, r: rad * 0.82, type: '岩への衝突', ret: 0.2 });
          }
          rIdx++;
        }
      }
    }

    trunkMesh.count = tIdx;
    needle1Mesh.count = tIdx;
    needle2Mesh.count = tIdx;
    cap1Mesh.count = tIdx;
    cap2Mesh.count = tIdx;
    rockMesh.count = rIdx;
    for (const m of [trunkMesh, needle1Mesh, needle2Mesh, cap1Mesh, cap2Mesh, rockMesh]) {
      m.instanceMatrix.needsUpdate = true;
    }
  }

  // Smooth atmosphere & lighting updater (altitude + time-of-day + cave interior dimming).
  let lightIdx = 0;
  let lightBlend = 0;
  let curPreset = LIGHT_PRESETS[0];
  let caveDark = 0;
  const caveFogColor = new T.Color(0x0d2638);
  const tmpFogColor = new T.Color();
  const tmpSunColor = new T.Color();

  function setLightPreset(idx) {
    lightIdx = ((idx % LIGHT_PRESETS.length) + LIGHT_PRESETS.length) % LIGHT_PRESETS.length;
    curPreset = LIGHT_PRESETS[lightIdx];
    lightBlend = 1;
    return curPreset.name;
  }

  function updateAtmosphere(dt, camPos, playerY, inCave, elapsed) {
    sky.position.copy(camPos);
    skyUniforms.uTime.value = elapsed;

    // Altitude deepens zenith blue toward deep stratosphere at 5,600 m.
    const altT = smooth(1500, 5600, playerY);
    const k = Math.min(1, dt * 3.5 + (lightBlend > 0 ? 0.08 : 0));
    if (lightBlend > 0) lightBlend = Math.max(0, lightBlend - dt);

    const targetZenith = curPreset.zenith.clone();
    if (lightIdx === 0) targetZenith.lerp(new T.Color(0x092759), altT * 0.65);

    skyUniforms.uZenith.value.lerp(targetZenith, k);
    skyUniforms.uHorizon.value.lerp(curPreset.horizon, k);
    skyUniforms.uSunDir.value.lerp(curPreset.sunDir, k).normalize();
    skyUniforms.uSunColor.value.lerp(curPreset.sunColor, k);
    skyUniforms.uStars.value = lerp(skyUniforms.uStars.value, Math.max(curPreset.starAlpha, lightIdx === 0 ? altT * 0.25 : 0), k);
    skyUniforms.uAurora.value = lerp(skyUniforms.uAurora.value, curPreset.auroraAlpha, k);

    caveDark = lerp(caveDark, inCave ? 1 : 0, Math.min(1, dt * 4.2));

    tmpFogColor.copy(curPreset.fog).lerp(caveFogColor, caveDark * 0.92);
    scene.fog.color.lerp(tmpFogColor, Math.min(1, dt * 4.0));
    // Crisp clear air high on the mountain, thicker mist in low valleys, tight mystical haze inside caves.
    const altFog = lerp(0.000145, 0.000052, altT) * curPreset.fogScale;
    const targetDensity = lerp(altFog, 0.0072, caveDark);
    scene.fog.density = lerp(scene.fog.density, targetDensity, Math.min(1, dt * 3.8));

    tmpSunColor.copy(curPreset.sunColor);
    sun.color.lerp(tmpSunColor, k);
    sun.intensity = lerp(sun.intensity, curPreset.sunIntensity * (1 - caveDark * 0.88), Math.min(1, dt * 4.5));
    hemi.color.lerp(curPreset.hemiSky, k);
    hemi.groundColor.lerp(curPreset.hemiGround, k);
    hemi.intensity = lerp(hemi.intensity, curPreset.hemiIntensity * (1 - caveDark * 0.52), Math.min(1, dt * 4.5));
    renderer.toneMappingExposure = lerp(renderer.toneMappingExposure, curPreset.exposure, k);

    // Snap directional shadow camera tightly around player for razor-sharp shadows anywhere on 30 km mountain.
    const snap = 2.0;
    const sx = Math.round(camPos.x / snap) * snap;
    const sz = Math.round(camPos.z / snap) * snap;
    sun.position.set(
      sx + skyUniforms.uSunDir.value.x * 220,
      playerY + skyUniforms.uSunDir.value.y * 220,
      sz + skyUniforms.uSunDir.value.z * 220
    );
    sun.target.position.set(sx, playerY, sz);
    sun.target.updateMatrixWorld();

    // Gentle cloud-sea drift.
    cloudTex.offset.x = (elapsed * 0.004) % 1;
    cloudTex.offset.y = (elapsed * 0.0022) % 1;
    cloudMat.color.lerp(curPreset.cloudColor, k);
    cloudMat.opacity = lerp(cloudMat.opacity, curPreset.cloudOpacity * (1 - caveDark), k);
    cloudLayer2.material.color.copy(cloudMat.color);
  }

  return {
    sun,
    hemi,
    updateTerrain,
    updateProps,
    updateAtmosphere,
    setLightPreset,
    getLightIndex: () => lightIdx,
    getLightPresetName: () => curPreset.name,
    activeObstacles,
    cloudLayer1,
    cloudLayer2,
  };
}
