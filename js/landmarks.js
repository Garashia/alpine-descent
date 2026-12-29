import * as T from 'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js';
import {
  H,
  clamp,
  lerp,
  smooth,
  SUMMIT_POS,
  BASE_VILLAGE,
  BASE_ALT,
  MID_HUB,
  MID_HUB_ALT,
  SUMMIT_STATION,
  HOT_SPRING,
  HOT_SPRING_ALT,
  FROZEN_LAKE,
  LAKE_ALT,
  CANYON_PTS,
  GONDOLA_LINES,
  CAVES,
  LANDMARKS,
} from './terrain.js';

function makeSignTexture(label, sublabel, bg = '#1e3e52', accent = '#d8f3ff') {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 768, 192);
  g.strokeStyle = accent;
  g.lineWidth = 7;
  g.strokeRect(8, 8, 752, 176);
  g.fillStyle = '#ffffff';
  g.font = 'bold 54px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText(label, 384, sublabel ? 92 : 114);
  if (sublabel) {
    g.fillStyle = accent;
    g.font = 'bold 30px system-ui, sans-serif';
    g.fillText(sublabel, 384, 146);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function addBox(w, h, d, mat, x, y, z, parent, shadow = true) {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCylinderBetween(a, b, r, mat, parent, segs = 6) {
  const v = b.clone().sub(a);
  const len = v.length();
  if (len < 0.01) return null;
  const m = new T.Mesh(new T.CylinderGeometry(r, r, len, segs), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
  parent.add(m);
  return m;
}

// Compute world position along a gondola line with realistic catenary sag between towers.
export function gondolaPos(line, t, lane = -1) {
  const ax = line.ax;
  const az = line.az;
  const bx = line.bx;
  const bz = line.bz;
  const dx = bx - ax;
  const dz = bz - az;
  const hLen = Math.hypot(dx, dz) || 1;
  const rx = -dz / hLen;
  const rz = dx / hLen;
  const laneOff = lane * 2.8;

  const tc = clamp(t, 0, 1);
  const x = lerp(ax, bx, tc) + rx * laneOff;
  const z = lerp(az, bz, tc) + rz * laneOff;

  const N = line.towerCount;
  const seg = Math.min(N - 1, Math.floor(tc * N));
  const f = tc * N - seg;

  const stationClear = (u) => {
    const s = 1 - smooth(0, 0.06, u) + smooth(0.94, 1, u);
    const sx = lerp(ax, bx, u) + rx * laneOff;
    const sz = lerp(az, bz, u) + rz * laneOff;
    return H(sx, sz) + lerp(22, 4.8, clamp(s, 0, 1));
  };
  const y0 = stationClear(seg / N);
  const y1 = stationClear((seg + 1) / N);
  const sag = 3.2 * 4 * f * (1 - f);
  const y = Math.max(lerp(y0, y1, f) - sag, H(x, z) + 4.4);
  return new T.Vector3(x, y, z);
}

export function buildLandmarks(scene) {
  const staticObstacles = [];
  const animated = []; // callbacks(elapsed, dt, playerPos)
  const gondolaRuntime = [];

  // Shared materials.
  const steel = new T.MeshStandardMaterial({ color: 0x455a69, metalness: 0.55, roughness: 0.5 });
  const darkSteel = new T.MeshStandardMaterial({ color: 0x26323a, metalness: 0.6, roughness: 0.45 });
  const red = new T.MeshStandardMaterial({ color: 0xcf2f40, roughness: 0.55 });
  const vermilion = new T.MeshStandardMaterial({ color: 0xd43825, roughness: 0.62 });
  const timber = new T.MeshStandardMaterial({ color: 0x6b4d37, roughness: 0.92 });
  const darkTimber = new T.MeshStandardMaterial({ color: 0x3f2d22, roughness: 0.95 });
  const stone = new T.MeshStandardMaterial({ color: 0x6e7882, roughness: 0.95 });
  const darkStone = new T.MeshStandardMaterial({ color: 0x394048, roughness: 0.96 });
  const snowMat = new T.MeshStandardMaterial({ color: 0xeef5fb, roughness: 0.86 });
  const iceMat = new T.MeshStandardMaterial({ color: 0x7bc2e0, roughness: 0.22, metalness: 0.08, transparent: true, opacity: 0.88 });
  const warmGlow = new T.MeshStandardMaterial({ color: 0xffd58a, emissive: 0xffa43c, emissiveIntensity: 1.5, roughness: 0.35 });
  const cyanGlow = new T.MeshStandardMaterial({ color: 0x9cf7ff, emissive: 0x2ad9ff, emissiveIntensity: 1.35, roughness: 0.25 });
  const amberGlow = new T.MeshStandardMaterial({ color: 0xffe29c, emissive: 0xff9a26, emissiveIntensity: 1.5, roughness: 0.3 });
  const asphalt = new T.MeshStandardMaterial({ color: 0x3f474f, roughness: 0.95 });
  const stripe = new T.MeshStandardMaterial({ color: 0xe6e8df, roughness: 0.9 });
  const glassMat = new T.MeshStandardMaterial({ color: 0x3b7188, metalness: 0.35, roughness: 0.24, transparent: true, opacity: 0.68 });
  const cabinGlass = new T.MeshStandardMaterial({ color: 0x5ca0b8, metalness: 0.2, roughness: 0.2, transparent: true, opacity: 0.56, depthWrite: false });
  const tireMat = new T.MeshStandardMaterial({ color: 0x1d2327, roughness: 1 });
  const whiteMat = new T.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.6 });
  const goldMat = new T.MeshStandardMaterial({ color: 0xffd65c, metalness: 0.92, roughness: 0.16, emissive: 0x5a3b00, emissiveIntensity: 0.35 });

  function makeCabin() {
    const g = new T.Group();
    addBox(2.7, 0.3, 2.9, darkSteel, 0, -1.15, 0, g, false);
    addBox(2.62, 0.42, 2.8, red, 0, -0.82, 0, g, false);
    addBox(2.7, 0.32, 2.9, red, 0, 1.25, 0, g, false);
    for (const s of [-1, 1]) {
      addBox(0.14, 1.85, 2.7, cabinGlass, s * 1.25, 0.22, 0, g, false);
      addBox(2.4, 1.85, 0.14, cabinGlass, 0, 0.22, s * 1.32, g, false);
      for (const z of [-1.33, 1.33]) addBox(0.18, 2.15, 0.18, darkSteel, s * 1.27, 0.12, z, g, false);
    }
    addBox(0.18, 1.55, 0.18, steel, 0, 2.05, 0, g, false);
    addBox(0.75, 0.28, 0.42, darkSteel, 0, 2.7, 0, g, false);
    scene.add(g);
    return g;
  }

  function makeSign(label, sub, x, z, yOff, w, rotY = 0, bg = '#1b3b4e', posts = true) {
    const h = w * 0.25;
    const tex = makeSignTexture(label, sub, bg);
    const y = H(x, z);
    const grp = new T.Group();
    grp.position.set(x, y + yOff, z);
    grp.rotation.y = rotY;
    scene.add(grp);
    addBox(w + 0.16, h + 0.16, 0.16, darkSteel, 0, 0, 0, grp, false);
    const frontMat = new T.MeshBasicMaterial({ map: tex });
    const front = new T.Mesh(new T.PlaneGeometry(w, h), frontMat);
    front.position.z = 0.09;
    grp.add(front);
    const back = new T.Mesh(new T.PlaneGeometry(w, h), frontMat);
    back.position.z = -0.09;
    back.rotation.y = Math.PI;
    grp.add(back);
    if (posts) {
      const postH = Math.max(0.5, yOff - h * 0.5);
      for (const s of [-1, 1]) {
        addBox(0.22, postH + 0.4, 0.22, darkSteel, s * w * 0.36, -h * 0.5 - postH * 0.5, 0, grp, false);
      }
    }
    return grp;
  }

  // -------------------------------------------------------------------------
  // 1. Two-Stage Gondola Network (Base <-> Mid Hub <-> Summit)
  // -------------------------------------------------------------------------
  function buildStation(x, z, rotY, name, sub) {
    const y = H(x, z);
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    scene.add(g);
    addBox(16, 0.5, 14, steel, 0, 0.15, 0, g);
    addBox(16.8, 0.95, 14.8, timber, 0, 6.2, 0, g);
    addBox(17.6, 0.6, 15.6, snowMat, 0, 6.9, 0, g);
    for (const sx of [-7.2, 7.2]) {
      for (const sz of [-6.0, 6.0]) {
        addBox(0.55, 6.0, 0.55, darkSteel, sx, 3.0, sz, g);
      }
    }
    const signTex = makeSignTexture(name, sub, '#1b4757', '#9df7e1');
    const signMat = new T.MeshBasicMaterial({ map: signTex });
    const signPlane = new T.Mesh(new T.PlaneGeometry(13, 3.2), signMat);
    signPlane.position.set(0, 8.6, 7.55);
    g.add(signPlane);
    const signBack = new T.Mesh(new T.PlaneGeometry(13, 3.2), signMat);
    signBack.position.set(0, 8.6, -7.55);
    signBack.rotation.y = Math.PI;
    g.add(signBack);
  }

  for (const line of GONDOLA_LINES) {
    const dx = line.bx - line.ax;
    const dz = line.bz - line.az;
    const len = Math.hypot(dx, dz);
    const rotY = Math.atan2(dx, dz);

    // Twin cables (segmented smoothly to show real catenary sag).
    const cSegs = line.towerCount * 4;
    for (const lane of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= cSegs; i++) {
        pts.push(gondolaPos(line, i / cSegs, lane).add(new T.Vector3(0, 2.75, 0)));
      }
      const cGeo = new T.BufferGeometry().setFromPoints(pts);
      const cLine = new T.Line(cGeo, new T.LineBasicMaterial({ color: 0x2a3942 }));
      scene.add(cLine);
    }

    // Steel support towers.
    for (let i = 1; i < line.towerCount; i++) {
      const p = gondolaPos(line, i / line.towerCount, 0);
      const gy = H(p.x, p.z);
      const h = p.y - gy + 2.85;
      addBox(1.1, h, 1.1, steel, p.x, gy + h * 0.5 - 1.2, p.z, scene, false);
      const arm = addBox(8.2, 0.55, 0.85, darkSteel, p.x, p.y + 2.75, p.z, scene, false);
      arm.rotation.y = rotY;
      staticObstacles.push({ x: p.x, z: p.z, r: 0.9, type: 'リフト支柱に衝突', ret: 0.16 });
    }

    const cabins = Array.from({ length: line.cabins }, (_, i) => ({
      mesh: makeCabin(),
      phase: i / line.cabins,
    }));
    gondolaRuntime.push({ line, length: len, clock: 0, cabins });
  }

  // Station buildings.
  buildStation(GONDOLA_LINES[0].ax, GONDOLA_LINES[0].az, Math.atan2(GONDOLA_LINES[0].bx - GONDOLA_LINES[0].ax, GONDOLA_LINES[0].bz - GONDOLA_LINES[0].az), 'BASE STATION', `${BASE_ALT} m · 山麓`);
  buildStation(MID_HUB.x, MID_HUB.z, 0.4, 'MID HUB', `${MID_HUB_ALT} m · 中腹乗換`);
  buildStation(SUMMIT_STATION.x, SUMMIT_STATION.z, Math.atan2(GONDOLA_LINES[1].bx - GONDOLA_LINES[1].ax, GONDOLA_LINES[1].bz - GONDOLA_LINES[1].az), 'SUMMIT STATION', `${Math.round(H(SUMMIT_STATION.x, SUMMIT_STATION.z))} m · 山頂`);

  // -------------------------------------------------------------------------
  // 2. Base Village, Lodge & Parking Lot
  // -------------------------------------------------------------------------
  {
    const vx = BASE_VILLAGE.x + 28;
    const vz = BASE_VILLAGE.z + 24;
    addBox(134, 0.14, 114, asphalt, vx, BASE_ALT + 0.04, vz, scene, false);
    // Parking stall markings.
    for (const row of [-28, 22]) {
      for (let i = 0; i < 10; i++) {
        addBox(0.14, 0.04, 6.2, stripe, vx - 36 + i * 7.8, BASE_ALT + 0.14, vz + row, scene, false);
      }
    }
    // Crosswalk.
    for (let i = 0; i < 8; i++) addBox(7.0, 0.04, 0.55, stripe, vx - 48, BASE_ALT + 0.14, vz - 8 + i * 1.4, scene, false);
    // Parked cars.
    const carColors = [0x263847, 0x99353c, 0xcfd7de, 0x2f6c88, 0x5c666d, 0x3b6e56];
    const spawnCar = (cx, cz, paint, rot = 0) => {
      const g = new T.Group();
      g.position.set(cx, BASE_ALT + 0.12, cz);
      g.rotation.y = rot;
      scene.add(g);
      const bodyMat = new T.MeshStandardMaterial({ color: paint, metalness: 0.35, roughness: 0.4 });
      addBox(2.0, 0.72, 4.6, bodyMat, 0, 0.62, 0, g);
      addBox(1.66, 0.72, 2.4, glassMat, 0, 1.25, -0.15, g);
      addBox(1.74, 0.15, 2.45, bodyMat, 0, 1.66, -0.15, g);
      addBox(1.5, 0.1, 1.8, snowMat, 0, 1.77, -0.15, g, false);
      for (const s of [-1, 1]) {
        for (const wz of [-1.42, 1.4]) {
          const t = new T.Mesh(new T.CylinderGeometry(0.36, 0.36, 0.25, 12), tireMat);
          t.rotation.z = Math.PI / 2;
          t.position.set(s * 0.98, 0.38, wz);
          g.add(t);
        }
      }
      staticObstacles.push({ x: cx, z: cz, hw: 1.1, hd: 2.35, type: '駐車車両への衝突', ret: 0.1 });
    };
    for (let i = 0; i < 8; i++) {
      spawnCar(vx - 32 + i * 7.8, vz - 28, carColors[i % carColors.length]);
      if (i !== 2 && i !== 5) spawnCar(vx - 32 + i * 7.8, vz + 22, carColors[(i + 3) % carColors.length], Math.PI);
    }

    // Alpine Base Lodge beside the parking lot.
    const lx = BASE_VILLAGE.x - 18;
    const lz = BASE_VILLAGE.z - 52;
    const lodge = new T.Group();
    lodge.position.set(lx, BASE_ALT, lz);
    scene.add(lodge);
    addBox(30, 8.5, 16, timber, 0, 4.25, 0, lodge);
    addBox(32, 0.8, 18, darkTimber, 0, 8.6, 0, lodge);
    const roofL = addBox(32.5, 0.7, 11.5, darkTimber, 0, 11.4, -4.4, lodge);
    roofL.rotation.x = 0.45;
    const roofR = addBox(32.5, 0.7, 11.5, darkTimber, 0, 11.4, 4.4, lodge);
    roofR.rotation.x = -0.45;
    const sRoofL = addBox(32.6, 0.45, 11.4, snowMat, 0, 11.95, -4.3, lodge, false);
    sRoofL.rotation.x = 0.45;
    const sRoofR = addBox(32.6, 0.45, 11.4, snowMat, 0, 11.95, 4.3, lodge, false);
    sRoofR.rotation.x = -0.45;
    for (let i = -2; i <= 2; i++) {
      addBox(3.4, 2.5, 0.25, warmGlow, i * 5.2, 4.2, 8.05, lodge, false);
      addBox(3.4, 2.5, 0.25, warmGlow, i * 5.2, 4.2, -8.05, lodge, false);
    }
    const lodgeLight = new T.PointLight(0xffbe6b, 40, 58, 1.4);
    lodgeLight.position.set(lx, BASE_ALT + 5, lz + 13);
    scene.add(lodgeLight);
    staticObstacles.push({ x: lx, z: lz, hw: 15.6, hd: 8.8, type: '山麓ロッジに衝突', ret: 0.12 });
    // Warm lamp posts illuminating the base parking area during sunset & twilight.
    for (const [lpx, lpz] of [[vx - 44, vz - 36], [vx + 12, vz - 36], [vx - 44, vz + 32], [vx + 12, vz + 32]]) {
      addBox(0.32, 7.2, 0.32, darkSteel, lpx, BASE_ALT + 3.6, lpz, scene, false);
      addBox(1.1, 0.35, 0.65, warmGlow, lpx, BASE_ALT + 7.2, lpz, scene, false);
      const pl = new T.PointLight(0xffcb80, 48, 62, 1.35);
      pl.position.set(lpx, BASE_ALT + 6.9, lpz);
      scene.add(pl);
    }
    makeSign('GARASHIA BASE VILLAGE', '標高 1,367m · PARKING', vx - 46, vz - 48, 4.2, 12, 0.15, '#214563');
  }

  // -------------------------------------------------------------------------
  // 3. Enterable 3D Caves (Azure Ice Through-Cave & Crystal Sanctuary Cave)
  // -------------------------------------------------------------------------
  const cavePulseMats = [];
  for (const cave of CAVES) {
    const isAzure = cave.id === 'azure-cave';
    const segsU = 56;
    const segsV = 16;
    const positions = [];
    const colors = [];
    const indices = [];
    const colTmp = new T.Color();

    for (let iu = 0; iu <= segsU; iu++) {
      const t = iu / segsU;
      const p = cave.point(t);
      const tg = cave.tangent(t);
      const hLen = Math.hypot(tg.x, tg.z) || 1;
      const rx = -tg.z / hLen;
      const rz = tg.x / hLen;
      const halfW = cave.widthAt(t);
      const ceilH = cave.heightAt(t);

      for (let iv = 0; iv <= segsV; iv++) {
        // Arc goes from right floor (-pi/2?) -> around ceiling -> left floor -> across floor cleanly.
        const a = (iv / segsV) * Math.PI * 2;
        const cosA = Math.cos(a);
        const sinA = Math.sin(a);
        // Flatten bottom smoothly into skiable trough floor; keep upper arch vaulted.
        const wobble = 1 + 0.08 * Math.sin(t * 29 + a * 3) + 0.05 * Math.cos(t * 47 - a * 5);
        let localX = cosA * halfW * wobble;
        let localY;
        if (sinA <= 0) {
          // Flat skiable tunnel floor matching physics cave height seamlessly.
          localY = -0.12;
        } else {
          localY = Math.pow(sinA, 0.85) * ceilH * wobble;
        }
        positions.push(p.x + rx * localX, p.y + localY, p.z + rz * localX);

        if (isAzure) {
          const iceT = 0.5 + 0.5 * Math.sin(t * 14 + a * 2);
          colTmp.setRGB(
            lerp(0.14, 0.34, iceT) + (sinA < 0 ? 0.14 : 0),
            lerp(0.42, 0.72, iceT) + (sinA < 0 ? 0.14 : 0),
            lerp(0.68, 0.94, iceT) + (sinA < 0 ? 0.06 : 0)
          );
        } else {
          const rockT = 0.5 + 0.5 * Math.sin(t * 18 - a * 3);
          colTmp.setRGB(
            lerp(0.14, 0.24, rockT) + (sinA < 0 ? 0.08 : 0),
            lerp(0.18, 0.32, rockT) + (sinA < 0 ? 0.10 : 0),
            lerp(0.28, 0.44, rockT) + (sinA < 0 ? 0.12 : 0)
          );
        }
        colors.push(colTmp.r, colTmp.g, colTmp.b);
      }
    }

    const ring = segsV + 1;
    for (let iu = 0; iu < segsU; iu++) {
      for (let iv = 0; iv < segsV; iv++) {
        const a = iu * ring + iv;
        const b = a + 1;
        const c = a + ring;
        const d = c + 1;
        // Double-sided inward tube so faces are visible from inside and portals never cull.
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const caveMat = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: isAzure ? 0.32 : 0.72,
      metalness: isAzure ? 0.08 : 0.05,
      side: T.DoubleSide,
    });
    scene.add(new T.Mesh(geo, caveMat));

    // Close back wall of dead-end Crystal Cave.
    if (!cave.through) {
      const endP = cave.point(1);
      const endCap = new T.Mesh(new T.SphereGeometry(cave.widthEnd * 1.15, 16, 12), caveMat);
      endCap.position.set(endP.x, endP.y + 4, endP.z);
      endCap.scale.set(1.2, 0.9, 1.2);
      scene.add(endCap);
    }

    // Thick overhanging rock/ice portal collars so zero gaps peek past the terrain cutout!
    const buildPortalArch = (p, tg, w, h, signDir) => {
      const yaw = Math.atan2(tg.x * signDir, tg.z * signDir);
      const arch = new T.Group();
      arch.position.set(p.x, p.y - 1.5, p.z);
      arch.rotation.y = yaw;
      scene.add(arch);
      const rimMat = isAzure ? iceMat : darkStone;
      const archTorus = new T.Mesh(new T.TorusGeometry(w * 0.86, 4.6, 10, 20, Math.PI * 1.05), rimMat);
      archTorus.position.set(0, h * 0.25, 0);
      archTorus.scale.set(1.05, (h / w) * 1.02, 1.75);
      arch.add(archTorus);
      // Snow cap mound blending portal seamlessly into slope above.
      const cap = new T.Mesh(new T.SphereGeometry(w * 1.05, 14, 10), snowMat);
      cap.position.set(0, h * 1.08, -2.2);
      cap.scale.set(1.3, 0.52, 1.05);
      arch.add(cap);
      // Flanking boulders + ice teeth.
      for (const s of [-1, 1]) {
        const b = new T.Mesh(new T.DodecahedronGeometry(4.8, 0), isAzure ? stone : darkStone);
        b.position.set(s * w * 0.96, 2.2, 0.8);
        b.scale.set(1.2, 1.6, 1.6);
        arch.add(b);
      }
      // Hanging portal icicles.
      for (let k = -3; k <= 3; k++) {
        const ic = new T.Mesh(new T.ConeGeometry(0.42, 2.6 + Math.abs(k) * 0.35, 6), iceMat);
        ic.rotation.x = Math.PI;
        ic.position.set(k * w * 0.21, h * 0.92 - Math.abs(k) * 0.6, 2.8);
        arch.add(ic);
      }
      // Subtle discovery marker lantern beside entrance so players notice the cave from afar!
      const lx = p.x + tg.z * signDir * (w + 3.2);
      const lz = p.z - tg.x * signDir * (w + 3.2);
      const ly = H(lx, lz);
      addBox(0.32, 3.2, 0.32, darkTimber, lx, ly + 1.6, lz, scene, false);
      const lantern = new T.Mesh(new T.OctahedronGeometry(0.6, 0), isAzure ? cyanGlow : amberGlow);
      lantern.position.set(lx, ly + 3.4, lz);
      scene.add(lantern);
    };
    buildPortalArch(cave.point(0), cave.startTan, cave.widthStart, cave.heightStart, 1);
    if (cave.through) buildPortalArch(cave.point(1), cave.endTan, cave.widthEnd, cave.heightEnd, -1);

    // Interior glowing crystals, icicles, and atmospheric point lights.
    const crystalMat = (isAzure ? cyanGlow : new T.MeshStandardMaterial({ color: 0x7efce8, emissive: 0x1fc7c9, emissiveIntensity: 1.6, roughness: 0.2 })).clone();
    const amberCrystal = new T.MeshStandardMaterial({ color: 0xffd17d, emissive: 0xff9228, emissiveIntensity: 1.4, roughness: 0.2 });
    cavePulseMats.push(crystalMat);

    const lightCount = isAzure ? 7 : 5;
    for (let i = 1; i <= lightCount; i++) {
      const t = i / (lightCount + 1);
      const p = cave.point(t);
      const pl = new T.PointLight(isAzure ? 0x5be3ff : (i % 2 ? 0x45f5dc : 0xffae4a), isAzure ? 75 : 95, 58, 1.3);
      pl.position.set(p.x, p.y + cave.heightAt(t) * 0.65, p.z);
      scene.add(pl);
    }

    for (let i = 2; i < 44; i++) {
      const t = i / 46;
      const p = cave.point(t);
      const tg = cave.tangent(t);
      const hLen = Math.hypot(tg.x, tg.z) || 1;
      const rx = -tg.z / hLen;
      const rz = tg.x / hLen;
      const side = i % 2 === 0 ? 1 : -1;
      const hw = cave.widthAt(t);
      const crysH = (isAzure ? 1.8 : 2.8) + ((i * 7) % 5) * 0.7;
      const cm = (!isAzure && i % 5 === 0) ? amberCrystal : crystalMat;
      const mesh = new T.Mesh(new T.ConeGeometry(0.42 + ((i * 3) % 4) * 0.14, crysH, 5), cm);
      mesh.position.set(p.x + rx * side * (hw * 0.68), p.y + 1.1, p.z + rz * side * (hw * 0.68));
      mesh.rotation.set(((i % 3) - 1) * 0.35, i, side * 0.55);
      scene.add(mesh);

      // Hanging ceiling icicles.
      if (isAzure && i % 2 === 0) {
        const ic = new T.Mesh(new T.ConeGeometry(0.35, 2.2 + (i % 4) * 0.6, 5), iceMat);
        ic.rotation.x = Math.PI;
        ic.position.set(p.x + rx * ((i % 5) - 2) * 2.1, p.y + cave.heightAt(t) - 1.2, p.z + rz * ((i % 5) - 2) * 2.1);
        scene.add(ic);
      }
    }

    // Secret Crystal Sanctuary centerpiece: Golden Skis altar + glowing pool + campfire!
    if (!cave.through) {
      const cp = cave.point(0.84);
      // Subterranean glowing ice pool.
      const pool = new T.Mesh(new T.CircleGeometry(9.5, 24), new T.MeshStandardMaterial({ color: 0x35c9d8, emissive: 0x0b5868, emissiveIntensity: 0.75, roughness: 0.12 }));
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(cp.x - 4, cp.y + 0.08, cp.z - 2);
      scene.add(pool);
      // Stone altar with legendary Golden Skis!
      const ax = cp.x + 2.5;
      const az = cp.z + 2.5;
      const altar = new T.Mesh(new T.CylinderGeometry(1.6, 2.1, 1.3, 8), darkStone);
      altar.position.set(ax, cp.y + 0.65, az);
      scene.add(altar);
      const goldenSkis = new T.Group();
      goldenSkis.position.set(ax, cp.y + 2.55, az);
      for (const s of [-0.32, 0.32]) {
        const ski = addBox(0.22, 0.08, 2.4, goldMat, s, 0, 0, goldenSkis, false);
        ski.rotation.x = -0.35;
      }
      scene.add(goldenSkis);
      animated.push((elapsed) => {
        goldenSkis.rotation.y = elapsed * 0.75;
        goldenSkis.position.y = cp.y + 2.55 + Math.sin(elapsed * 2.1) * 0.18;
      });
    }
  }
  animated.push((elapsed) => {
    const pulse = 1.15 + 0.45 * Math.sin(elapsed * 1.9);
    for (const m of cavePulseMats) m.emissiveIntensity = pulse;
  });

  // -------------------------------------------------------------------------
  // 4. Summit Peak Marker & Prayer Flags (5,600 m!)
  // -------------------------------------------------------------------------
  {
    const sx = SUMMIT_POS.x;
    const sz = SUMMIT_POS.z;
    const sy = H(sx, sz);
    const cairn = new T.Mesh(new T.ConeGeometry(2.6, 3.2, 7), stone);
    cairn.position.set(sx, sy + 1.5, sz);
    scene.add(cairn);
    addBox(0.26, 6.2, 0.26, timber, sx, sy + 3.1, sz, scene);
    makeSign('MT. GARASHIA SUMMIT', '標高 5,600 m', sx, sz - 0.1, 6.4, 7.2, 0.2, '#243a4d');

    // Colorful fluttering prayer flags across summit poles.
    const flagColors = [0x2a7cd9, 0xf7f9fb, 0xdc3a3a, 0x269d5c, 0xf0c93a];
    const pA = new T.Vector3(sx - 9, sy + 4.4, sz - 3);
    const pB = new T.Vector3(sx + 9, sy + 4.2, sz + 3);
    addBox(0.18, 4.8, 0.18, steel, pA.x, sy + 2.4, pA.z, scene, false);
    addBox(0.18, 4.8, 0.18, steel, pB.x, sy + 2.4, pB.z, scene, false);
    const flags = [];
    for (let i = 0; i < 12; i++) {
      const f = i / 11;
      const fp = pA.clone().lerp(pB, f);
      fp.y -= Math.sin(f * Math.PI) * 0.9;
      const fm = new T.Mesh(new T.PlaneGeometry(0.9, 0.65), new T.MeshBasicMaterial({ color: flagColors[i % 5], side: T.DoubleSide }));
      fm.position.set(fp.x, fp.y - 0.3, fp.z);
      scene.add(fm);
      flags.push({ m: fm, i });
    }
    animated.push((elapsed) => {
      for (const fl of flags) {
        fl.m.rotation.y = Math.sin(elapsed * 5.2 + fl.i * 0.7) * 0.45;
        fl.m.rotation.z = Math.cos(elapsed * 4.4 + fl.i * 0.5) * 0.18;
      }
    });
  }

  // -------------------------------------------------------------------------
  // 5. Obsidian Monolith (East Saddle)
  // -------------------------------------------------------------------------
  {
    const lm = LANDMARKS.find((l) => l.id === 'monolith');
    const y = H(lm.x, lm.z);
    const monoMat = new T.MeshStandardMaterial({ color: 0x0b0e13, metalness: 0.85, roughness: 0.12 });
    const glyphMat = new T.MeshStandardMaterial({ color: 0x76ffd9, emissive: 0x1ee5b5, emissiveIntensity: 1.4 });
    const m = addBox(2.4, 15.5, 1.0, monoMat, lm.x, y + 7.4, lm.z, scene);
    m.rotation.y = 0.52;
    const gRing = addBox(2.55, 0.35, 1.15, glyphMat, lm.x, y + 9.2, lm.z, scene, false);
    gRing.rotation.y = 0.52;
    const gRing2 = addBox(2.55, 0.18, 1.15, glyphMat, lm.x, y + 6.4, lm.z, scene, false);
    gRing2.rotation.y = 0.52;
    const ring = new T.Mesh(new T.RingGeometry(4.5, 5.2, 24), glyphMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(lm.x, y + 0.12, lm.z);
    scene.add(ring);
    const ml = new T.PointLight(0x28e6b8, 35, 38, 1.4);
    ml.position.set(lm.x, y + 8.5, lm.z + 2);
    scene.add(ml);
    animated.push((elapsed) => {
      glyphMat.emissiveIntensity = 0.9 + Math.sin(elapsed * 2.2) * 0.65;
    });
    staticObstacles.push({ x: lm.x, z: lm.z, r: 1.8, type: 'モノリスに接触', ret: 0.15 });
  }

  // -------------------------------------------------------------------------
  // 6. Crimson Mountain Shrine & Triple Torii Gates (East Sun Ridge)
  // -------------------------------------------------------------------------
  {
    const lm = LANDMARKS.find((l) => l.id === 'shrine');
    const g = new T.Group();
    g.position.set(lm.x, H(lm.x, lm.z), lm.z);
    g.rotation.y = 0.15;
    scene.add(g);
    for (let i = 0; i < 3; i++) {
      const tz = 15 - i * 8.5;
      addBox(0.55, 5.6, 0.55, vermilion, -2.5, 2.8, tz, g);
      addBox(0.55, 5.6, 0.55, vermilion, 2.5, 2.8, tz, g);
      addBox(6.8, 0.55, 0.72, vermilion, 0, 5.2, tz, g);
      addBox(7.8, 0.48, 0.85, darkStone, 0, 5.85, tz, g);
      addBox(5.6, 0.35, 0.42, vermilion, 0, 4.15, tz, g);
    }
    // Small snow-roofed wooden shrine hall.
    addBox(5.4, 3.6, 4.4, darkTimber, 0, 1.8, -11, g);
    addBox(6.4, 0.65, 5.4, darkStone, 0, 3.9, -11, g);
    addBox(6.0, 0.45, 5.0, snowMat, 0, 4.45, -11, g, false);
    addBox(1.5, 2.0, 0.2, warmGlow, 0, 1.7, -8.7, g, false);
    for (const sx of [-3.5, 3.5]) {
      addBox(0.7, 2.0, 0.7, stone, sx, 1.0, -5.8, g);
      addBox(0.95, 0.7, 0.95, warmGlow, sx, 2.2, -5.8, g, false);
    }
    const sl = new T.PointLight(0xffb55c, 42, 40, 1.4);
    sl.position.set(lm.x, H(lm.x, lm.z) + 3.2, lm.z - 6);
    scene.add(sl);
    staticObstacles.push({ x: lm.x, z: lm.z - 11, hw: 3.1, hd: 2.6, type: '山の社に接触', ret: 0.14 });
  }

  // -------------------------------------------------------------------------
  // 7. Crashed UFO Saucer (NW Crag)
  // -------------------------------------------------------------------------
  {
    const lm = LANDMARKS.find((l) => l.id === 'ufo');
    const y = H(lm.x, lm.z);
    const saucer = new T.Group();
    saucer.position.set(lm.x, y + 0.6, lm.z);
    saucer.rotation.set(0.32, 0.9, -0.22);
    scene.add(saucer);
    const hullMat = new T.MeshStandardMaterial({ color: 0x9aa6b2, metalness: 0.82, roughness: 0.28 });
    const hull = new T.Mesh(new T.CylinderGeometry(5.6, 8.8, 1.9, 20), hullMat);
    saucer.add(hull);
    const lower = new T.Mesh(new T.CylinderGeometry(8.8, 4.2, 1.5, 20), hullMat);
    lower.position.y = -1.6;
    saucer.add(lower);
    const dome = new T.Mesh(new T.SphereGeometry(4.1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), glassMat);
    dome.position.y = 0.85;
    saucer.add(dome);
    const rimLights = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const lmMat = (i % 2 ? cyanGlow : amberGlow).clone();
      const bulb = new T.Mesh(new T.SphereGeometry(0.45, 8, 8), lmMat);
      bulb.position.set(Math.cos(a) * 8.1, -0.45, Math.sin(a) * 8.1);
      saucer.add(bulb);
      rimLights.push({ mat: lmMat, i });
    }
    // Scorched skid furrow behind saucer.
    const skid = addBox(14, 0.35, 38, darkStone, lm.x - 10, y + 0.1, lm.z - 16, scene, false);
    skid.rotation.y = 0.55;
    const ul = new T.PointLight(0x45f2ff, 38, 44, 1.4);
    ul.position.set(lm.x, y + 3.8, lm.z + 2);
    scene.add(ul);
    animated.push((elapsed) => {
      for (const rl of rimLights) rl.mat.emissiveIntensity = 0.5 + 1.4 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * 3.8 + rl.i * 0.9), 2);
    });
    staticObstacles.push({ x: lm.x, z: lm.z, r: 7.2, type: '円盤の残骸に衝突', ret: 0.15 });
  }

  // -------------------------------------------------------------------------
  // 8. Abandoned Weather Radar Dome (West Twin Peak)
  // -------------------------------------------------------------------------
  {
    const lm = LANDMARKS.find((l) => l.id === 'radar');
    const y = H(lm.x, lm.z);
    addBox(12, 3.6, 12, stone, lm.x, y + 1.4, lm.z, scene);
    const dome = new T.Mesh(new T.IcosahedronGeometry(7.2, 1), whiteMat);
    dome.position.set(lm.x, y + 8.6, lm.z);
    dome.castShadow = true;
    scene.add(dome);
    // Bent radio mast with pulsing red beacon.
    const mast = addBox(0.32, 11.5, 0.32, steel, lm.x + 7.5, y + 5.6, lm.z + 5.5, scene);
    mast.rotation.z = -0.22;
    const beaconMat = new T.MeshStandardMaterial({ color: 0xff3b42, emissive: 0xff1e28, emissiveIntensity: 2.0 });
    const beacon = new T.Mesh(new T.SphereGeometry(0.45, 8, 8), beaconMat);
    beacon.position.set(lm.x + 8.8, y + 11.1, lm.z + 5.5);
    scene.add(beacon);
    animated.push((elapsed) => {
      beaconMat.emissiveIntensity = Math.sin(elapsed * 3.2) > 0.2 ? 3.0 : 0.25;
    });
    staticObstacles.push({ x: lm.x, z: lm.z, r: 7.5, type: 'レーダードームに衝突', ret: 0.12 });
  }

  // -------------------------------------------------------------------------
  // 9. Cloud-Sea Geothermal Hot Spring (Steaming Turquoise Pool!)
  // -------------------------------------------------------------------------
  const steamGroup = [];
  {
    const pool = new T.Mesh(
      new T.CircleGeometry(17.5, 28),
      new T.MeshStandardMaterial({ color: 0x38b6b8, emissive: 0x104c54, emissiveIntensity: 0.55, roughness: 0.14, transparent: true, opacity: 0.9 })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(HOT_SPRING.x, HOT_SPRING_ALT + 0.12, HOT_SPRING.z);
    scene.add(pool);
    // Ring of dark volcanic rocks & wooden deck + lantern.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 17.8 + Math.sin(i * 3) * 1.4;
      const rx = HOT_SPRING.x + Math.cos(a) * r;
      const rz = HOT_SPRING.z + Math.sin(a) * r;
      const rock = new T.Mesh(new T.DodecahedronGeometry(1.7 + (i % 3) * 0.7, 0), darkStone);
      rock.position.set(rx, HOT_SPRING_ALT + 0.75, rz);
      rock.scale.set(1.3, 0.72, 1.15);
      scene.add(rock);
    }
    addBox(9.5, 0.4, 3.6, timber, HOT_SPRING.x + 19, HOT_SPRING_ALT + 0.5, HOT_SPRING.z, scene);
    addBox(2.8, 0.55, 1.0, timber, HOT_SPRING.x + 19, HOT_SPRING_ALT + 1.05, HOT_SPRING.z - 0.8, scene);
    addBox(0.65, 2.2, 0.65, stone, HOT_SPRING.x + 16, HOT_SPRING_ALT + 1.1, HOT_SPRING.z + 3.2, scene);
    addBox(0.85, 0.65, 0.85, warmGlow, HOT_SPRING.x + 16, HOT_SPRING_ALT + 2.45, HOT_SPRING.z + 3.2, scene, false);

    // Rising steam puffs.
    const steamMat = new T.MeshBasicMaterial({ color: 0xeef9fc, transparent: true, opacity: 0.22, depthWrite: false });
    const steamGeo = new T.SphereGeometry(2.6, 8, 6);
    for (let i = 0; i < 18; i++) {
      const m = new T.Mesh(steamGeo, steamMat.clone());
      scene.add(m);
      steamGroup.push({ m, phase: i / 18, a: i * 1.9, rad: 3 + (i % 5) * 2.5 });
    }
    animated.push((elapsed) => {
      for (const st of steamGroup) {
        const u = (elapsed * 0.14 + st.phase) % 1;
        st.m.position.set(
          HOT_SPRING.x + Math.cos(st.a + elapsed * 0.2) * st.rad,
          HOT_SPRING_ALT + 0.6 + u * 18,
          HOT_SPRING.z + Math.sin(st.a + elapsed * 0.15) * st.rad
        );
        const s = 0.7 + u * 2.3;
        st.m.scale.set(s, s * 0.65, s);
        st.m.material.opacity = Math.sin(u * Math.PI) * 0.24;
      }
    });
  }

  // -------------------------------------------------------------------------
  // 10. Natural Glacier Stone Arch (you can ski right underneath!)
  // -------------------------------------------------------------------------
  {
    const lm = LANDMARKS.find((l) => l.id === 'arch');
    const y = H(lm.x, lm.z);
    const archGroup = new T.Group();
    archGroup.position.set(lm.x, y - 3.5, lm.z);
    archGroup.rotation.y = 0.42;
    scene.add(archGroup);
    const archMesh = new T.Mesh(new T.TorusGeometry(24, 5.2, 10, 26, Math.PI), iceMat);
    archMesh.scale.set(1.0, 1.05, 1.55);
    archGroup.add(archMesh);
    const topSnow = new T.Mesh(new T.TorusGeometry(26.5, 3.6, 8, 22, Math.PI * 0.85), snowMat);
    topSnow.rotation.z = Math.PI * 0.075;
    topSnow.position.y = 1.6;
    topSnow.scale.set(1.0, 1.02, 1.25);
    archGroup.add(topSnow);
    for (const s of [-1, 1]) {
      const pillar = new T.Mesh(new T.DodecahedronGeometry(8.5, 0), stone);
      pillar.position.set(s * 24, 2, 0);
      pillar.scale.set(1.1, 1.6, 1.2);
      archGroup.add(pillar);
    }
  }

  // -------------------------------------------------------------------------
  // 11. Natural Halfpipe Canyon Entrance Marker Flags
  // -------------------------------------------------------------------------
  {
    const p0 = CANYON_PTS[0];
    const p1 = CANYON_PTS[1];
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz) || 1;
    const rx = -dz / len;
    const rz = dx / len;
    for (const s of [-1, 1]) {
      const fx = p0.x + rx * s * 22;
      const fz = p0.z + rz * s * 22;
      const fy = H(fx, fz);
      addBox(0.18, 4.2, 0.18, timber, fx, fy + 2.1, fz, scene, false);
      addBox(1.3, 0.8, 0.1, amberGlow, fx + rx * s * -0.7, fy + 3.6, fz + rz * s * -0.7, scene, false);
    }
  }

  // -------------------------------------------------------------------------
  // 12. Giant Snowman Trio & Yeti Track Trail -> Crystal Cave!
  // -------------------------------------------------------------------------
  {
    const lm = LANDMARKS.find((l) => l.id === 'snowmen');
    const makeSnowman = (sx, sz, scale, rotY) => {
      const g = new T.Group();
      g.position.set(sx, H(sx, sz), sz);
      g.rotation.y = rotY;
      scene.add(g);
      const b1 = new T.Mesh(new T.SphereGeometry(2.5 * scale, 14, 12), snowMat);
      b1.position.y = 1.9 * scale; b1.castShadow = true; g.add(b1);
      const b2 = new T.Mesh(new T.SphereGeometry(1.85 * scale, 14, 12), snowMat);
      b2.position.y = 4.9 * scale; b2.castShadow = true; g.add(b2);
      const b3 = new T.Mesh(new T.SphereGeometry(1.3 * scale, 14, 12), snowMat);
      b3.position.y = 7.35 * scale; b3.castShadow = true; g.add(b3);
      // Red scarf & dark bucket hat.
      const scarf = new T.Mesh(new T.TorusGeometry(1.35 * scale, 0.34 * scale, 8, 16), red);
      scarf.rotation.x = Math.PI / 2; scarf.position.y = 6.2 * scale; g.add(scarf);
      const hat = new T.Mesh(new T.CylinderGeometry(1.0 * scale, 1.15 * scale, 1.5 * scale, 12), darkSteel);
      hat.position.y = 8.9 * scale; g.add(hat);
      const brim = new T.Mesh(new T.CylinderGeometry(1.65 * scale, 1.65 * scale, 0.16 * scale, 12), darkSteel);
      brim.position.y = 8.2 * scale; g.add(brim);
      // Carrot nose & coal eyes.
      const carrot = new T.Mesh(new T.ConeGeometry(0.28 * scale, 1.5 * scale, 8), new T.MeshStandardMaterial({ color: 0xf27d24 }));
      carrot.rotation.x = Math.PI / 2; carrot.position.set(0, 7.35 * scale, 1.6 * scale); g.add(carrot);
      for (const s of [-0.45, 0.45]) {
        const eye = new T.Mesh(new T.SphereGeometry(0.18 * scale, 8, 8), tireMat);
        eye.position.set(s * scale, 7.75 * scale, 1.15 * scale); g.add(eye);
      }
      // Stick arms.
      for (const s of [-1, 1]) {
        const arm = addBox(0.24 * scale, 3.2 * scale, 0.24 * scale, darkTimber, s * 2.5 * scale, 5.4 * scale, 0, g);
        arm.rotation.z = s * -0.95;
      }
      staticObstacles.push({ x: sx, z: sz, r: 2.3 * scale, type: '巨大雪だるまに衝突', ret: 0.28 });
    };
    makeSnowman(lm.x, lm.z, 1.32, 0.8);
    makeSnowman(lm.x - 8.5, lm.z + 5.2, 0.72, 0.5);
    makeSnowman(lm.x + 7.5, lm.z + 4.8, 0.58, 1.1);

    // Yeti giant footprints winding from Giant Snowmen straight to Crystal Cave entrance!
    const caveEntry = CAVES[1].point(0);
    const printMat = new T.MeshBasicMaterial({ color: 0x628099, transparent: true, opacity: 0.52 });
    const printGeo = new T.CircleGeometry(0.95, 10);
    const steps = 65;
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      const px = lerp(lm.x, caveEntry.x, f) + Math.sin(f * 14) * 28 + (i % 2 ? 1.3 : -1.3);
      const pz = lerp(lm.z, caveEntry.z, f) + Math.cos(f * 11) * 18;
      const py = H(px, pz) + 0.14;
      const pm = new T.Mesh(printGeo, printMat);
      pm.rotation.x = -Math.PI / 2;
      pm.scale.set(0.75, 1.45, 1);
      pm.position.set(px, py, pz);
      scene.add(pm);
    }
  }

  // -------------------------------------------------------------------------
  // 13. Abandoned Backcountry A-Frame Cabin (Woodsmoke!)
  // -------------------------------------------------------------------------
  {
    const lm = LANDMARKS.find((l) => l.id === 'cabin');
    const y = H(lm.x, lm.z);
    const cab = new T.Group();
    cab.position.set(lm.x, y, lm.z);
    cab.rotation.y = -0.35;
    scene.add(cab);
    const frameL = addBox(10.5, 0.65, 11.2, darkTimber, 0, 4.3, -2.5, cab);
    frameL.rotation.x = 0.92;
    const frameR = addBox(10.5, 0.65, 11.2, darkTimber, 0, 4.3, 2.5, cab);
    frameR.rotation.x = -0.92;
    const sL = addBox(10.6, 0.45, 11.0, snowMat, 0, 4.65, -2.6, cab, false);
    sL.rotation.x = 0.92;
    const sR = addBox(10.6, 0.45, 11.0, snowMat, 0, 4.65, 2.6, cab, false);
    sR.rotation.x = -0.92;
    addBox(9.8, 5.6, 5.6, timber, 0, 2.8, 0, cab);
    addBox(2.2, 2.4, 0.25, warmGlow, 5.0, 2.5, 0, cab, false);
    addBox(1.5, 7.6, 1.5, stone, -3.2, 5.2, -2.8, cab);
    const smokePuffs = [];
    const smGeo = new T.SphereGeometry(0.95, 7, 6);
    for (let i = 0; i < 8; i++) {
      const m = new T.Mesh(smGeo, new T.MeshBasicMaterial({ color: 0xd9e3eb, transparent: true, opacity: 0.25, depthWrite: false }));
      cab.add(m);
      smokePuffs.push({ m, p: i / 8 });
    }
    animated.push((elapsed) => {
      for (const s of smokePuffs) {
        const u = (elapsed * 0.18 + s.p) % 1;
        s.m.position.set(-3.2 + u * 5.2, 9.2 + u * 11, -2.8 + u * 2.2);
        const sc = 0.6 + u * 2.4;
        s.m.scale.set(sc, sc, sc);
        s.m.material.opacity = Math.sin(u * Math.PI) * 0.26;
      }
    });
    staticObstacles.push({ x: lm.x, z: lm.z, hw: 5.5, hd: 4.5, type: '廃キャビンに衝突', ret: 0.12 });
  }

  // -------------------------------------------------------------------------
  // 14. Frozen Mirror Lake Pier & Sunken Boat
  // -------------------------------------------------------------------------
  {
    const px = FROZEN_LAKE.x - 420;
    const pz = FROZEN_LAKE.z + 320;
    addBox(4.2, 0.35, 36, timber, px, LAKE_ALT + 0.55, pz, scene);
    for (let i = -3; i <= 3; i++) {
      addBox(0.32, 1.8, 0.32, darkTimber, px - 1.7, LAKE_ALT + 0.6, pz + i * 5.2, scene, false);
      addBox(0.32, 1.8, 0.32, darkTimber, px + 1.7, LAKE_ALT + 0.6, pz + i * 5.2, scene, false);
    }
    // Frozen ice crack lines stretching dramatically across the lake.
    const crackMat = new T.LineBasicMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.65 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const pts = [];
      let cx = FROZEN_LAKE.x;
      let cz = FROZEN_LAKE.z;
      for (let j = 0; j < 10; j++) {
        pts.push(new T.Vector3(cx, LAKE_ALT + 0.08, cz));
        cx += Math.cos(a + Math.sin(j * 1.4) * 0.4) * 72;
        cz += Math.sin(a + Math.cos(j * 1.2) * 0.4) * 52;
      }
      scene.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), crackMat));
    }
    // Subtle dark sunken boat silhouette beneath ice near pier.
    const boat = addBox(1.8, 0.4, 5.2, new T.MeshBasicMaterial({ color: 0x16384d, transparent: true, opacity: 0.45 }), px + 26, LAKE_ALT + 0.04, pz - 18, scene, false);
    boat.rotation.y = 0.65;
  }

  // -------------------------------------------------------------------------
  // 15. Stratospheric Weather Probe Balloon (East Peak 3,321 m)
  // -------------------------------------------------------------------------
  {
    const lm = LANDMARKS.find((l) => l.id === 'probe');
    const y = H(lm.x, lm.z);
    addBox(1.9, 1.4, 1.9, new T.MeshStandardMaterial({ color: 0xe0a82e, metalness: 0.35, roughness: 0.45 }), lm.x, y + 0.7, lm.z, scene);
    const balloon = new T.Mesh(new T.SphereGeometry(2.6, 16, 12), new T.MeshStandardMaterial({ color: 0xf7e17e, roughness: 0.5 }));
    balloon.position.set(lm.x + 1.4, y + 9.8, lm.z - 0.8);
    scene.add(balloon);
    const tether = addCylinderBetween(new T.Vector3(lm.x, y + 1.3, lm.z), balloon.position, 0.05, steel, scene, 5);
    const blinkMat = new T.MeshStandardMaterial({ color: 0xffae33, emissive: 0xff7700, emissiveIntensity: 2.0 });
    const blink = new T.Mesh(new T.SphereGeometry(0.28, 8, 8), blinkMat);
    blink.position.set(lm.x, y + 1.7, lm.z);
    scene.add(blink);
    animated.push((elapsed) => {
      balloon.position.x = lm.x + 1.4 + Math.sin(elapsed * 1.1) * 1.1;
      balloon.position.y = y + 9.8 + Math.cos(elapsed * 0.9) * 0.45;
      blinkMat.emissiveIntensity = Math.sin(elapsed * 4.5) > 0.3 ? 2.5 : 0.2;
      void tether;
    });
  }

  // Station proximity lookup for boarding/exiting either gondola line.
  function getStationNear(x, z) {
    for (let li = 0; li < GONDOLA_LINES.length; li++) {
      const l = GONDOLA_LINES[li];
      if (Math.hypot(x - l.ax, z - l.az) < 26) {
        return { lineIdx: li, end: 'a', label: li === 0 ? '中腹ハブ行き' : '山頂駅行き' };
      }
      if (Math.hypot(x - l.bx, z - l.bz) < 26) {
        return { lineIdx: li, end: 'b', label: li === 0 ? '山麓駅行き' : '中腹ハブ行き' };
      }
    }
    return null;
  }

  function update(dt, elapsed) {
    for (const rt of gondolaRuntime) {
      rt.clock = (rt.clock + (dt * rt.line.speed) / (rt.length * 2)) % 1;
      for (const c of rt.cabins) {
        const f = (c.phase + rt.clock) % 1;
        const t = f < 0.5 ? f * 2 : 2 - f * 2;
        const lane = f < 0.5 ? -1 : 1;
        c.mesh.position.copy(gondolaPos(rt.line, t, lane));
      }
    }
    for (const fn of animated) fn(elapsed, dt);
  }

  return {
    staticObstacles,
    makeCabin,
    getStationNear,
    update,
  };
}
