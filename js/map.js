import {
  H,
  clamp,
  lerp,
  GONDOLA_LINES,
  LANDMARKS,
  isOnLake,
  isInsideMassif,
  BASE_VILLAGE,
  MID_HUB,
  SUMMIT_STATION,
  CANYON_PTS,
} from './terrain.js';

export const MAP_HALF = 17500; // Covers 35 km × 35 km (full irregular ~15 km radius massif)

export function createTopoMap() {
  const SIZE = 320; // Fast one-time generation (~200 ms max), super crisp shaded relief
  const off = document.createElement('canvas');
  off.width = off.height = SIZE;
  const octx = off.getContext('2d');
  const img = octx.createImageData(SIZE, SIZE);
  const data = img.data;

  const grid = new Float32Array(SIZE * SIZE);
  const cellSpan = (MAP_HALF * 2) / SIZE;

  for (let iy = 0; iy < SIZE; iy++) {
    const z = -MAP_HALF + (iy + 0.5) * cellSpan;
    for (let ix = 0; ix < SIZE; ix++) {
      const x = -MAP_HALF + (ix + 0.5) * cellSpan;
      grid[iy * SIZE + ix] = H(x, z);
    }
  }

  for (let iy = 0; iy < SIZE; iy++) {
    const z = -MAP_HALF + (iy + 0.5) * cellSpan;
    const y0 = Math.max(0, iy - 1);
    const y1 = Math.min(SIZE - 1, iy + 1);
    for (let ix = 0; ix < SIZE; ix++) {
      const x = -MAP_HALF + (ix + 0.5) * cellSpan;
      const x0 = Math.max(0, ix - 1);
      const x1 = Math.min(SIZE - 1, ix + 1);
      const k = iy * SIZE + ix;
      const h = grid[k];
      const hx = (grid[iy * SIZE + x1] - grid[iy * SIZE + x0]) / ((x1 - x0) * cellSpan);
      const hz = (grid[y1 * SIZE + ix] - grid[y0 * SIZE + ix]) / ((y1 - y0) * cellSpan);
      const slope = Math.hypot(hx, hz);

      // Hillshade from NW sun.
      const invL = 1 / Math.hypot(hx, 1, hz);
      const nx = -hx * invL;
      const ny = invL;
      const nz = -hz * invL;
      const shade = clamp(nx * -0.58 + ny * 0.68 + nz * -0.45, 0.25, 1.08);

      let r, g, b;
      if (isOnLake(x, z)) {
        r = 78; g = 166; b = 204;
      } else if (h < 1750) {
        const t = clamp((h - 1000) / 750, 0, 1);
        r = lerp(34, 62, t); g = lerp(66, 94, t); b = lerp(74, 108, t);
      } else if (h < 2750) {
        const t = (h - 1750) / 1000;
        r = lerp(62, 138, t); g = lerp(94, 166, t); b = lerp(108, 186, t);
      } else if (h < 4050) {
        const t = (h - 2750) / 1300;
        r = lerp(138, 214, t); g = lerp(166, 228, t); b = lerp(186, 240, t);
      } else {
        const t = clamp((h - 4050) / 1550, 0, 1);
        r = lerp(214, 246, t); g = lerp(228, 250, t); b = lerp(240, 255, t);
      }

      // Darken steep cliff walls for readability.
      if (slope > 0.56) {
        const rockT = clamp((slope - 0.56) / 0.35, 0, 0.72);
        r = lerp(r, 56, rockT);
        g = lerp(g, 68, rockT);
        b = lerp(b, 84, rockT);
      }

      // Crisp elevation contour lines every 300 m (stronger every 1,200 m).
      const mod300 = ((h % 300) + 300) % 300;
      const mod1200 = ((h % 1200) + 1200) % 1200;
      if (mod1200 < 24 || mod1200 > 1176) {
        r *= 0.64; g *= 0.70; b *= 0.78;
      } else if (mod300 < 16 || mod300 > 284) {
        r *= 0.80; g *= 0.84; b *= 0.89;
      }

      // Softly darken outside the playable irregular mountain massif boundary.
      if (!isInsideMassif(x, z)) {
        r *= 0.55; g *= 0.58; b *= 0.64;
      }

      const p = k * 4;
      data[p] = clamp(r * shade, 0, 255);
      data[p + 1] = clamp(g * shade, 0, 255);
      data[p + 2] = clamp(b * shade, 0, 255);
      data[p + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);

  const worldToCanvas = (x, z, w, h) => ({
    u: ((x + MAP_HALF) / (MAP_HALF * 2)) * w,
    v: ((z + MAP_HALF) / (MAP_HALF * 2)) * h,
  });

  const canvasToWorld = (u, v, w, h) => ({
    x: (u / w) * (MAP_HALF * 2) - MAP_HALF,
    z: (v / h) * (MAP_HALF * 2) - MAP_HALF,
  });

  function drawOverlay(ctx, w, h, px, pz, heading, discovered, fullMode) {
    ctx.clearRect(0, 0, w, h);

    if (fullMode) {
      ctx.drawImage(off, 0, 0, w, h);
    } else {
      // Compact minimap follows player zoomed in slightly (~16 km view) or full massif view.
      ctx.drawImage(off, 0, 0, w, h);
    }

    // Halfpipe canyon polyline.
    ctx.strokeStyle = 'rgba(255, 210, 125, 0.75)';
    ctx.lineWidth = fullMode ? 2.5 : 1.5;
    ctx.beginPath();
    CANYON_PTS.forEach((pt, i) => {
      const { u, v } = worldToCanvas(pt.x, pt.z, w, h);
      if (i === 0) ctx.moveTo(u, v);
      else ctx.lineTo(u, v);
    });
    ctx.stroke();

    // Gondola lines.
    ctx.strokeStyle = '#7bf5d7';
    ctx.lineWidth = fullMode ? 2.6 : 1.6;
    for (const l of GONDOLA_LINES) {
      const a = worldToCanvas(l.ax, l.az, w, h);
      const b = worldToCanvas(l.bx, l.bz, w, h);
      ctx.beginPath();
      ctx.moveTo(a.u, a.v);
      ctx.lineTo(b.u, b.v);
      ctx.stroke();
    }

    // Gondola stations.
    ctx.fillStyle = '#a8ffea';
    for (const st of [BASE_VILLAGE, MID_HUB, SUMMIT_STATION]) {
      const s = worldToCanvas(st.x, st.z, w, h);
      const sz = fullMode ? 7 : 4.5;
      ctx.fillRect(s.u - sz * 0.5, s.v - sz * 0.5, sz, sz);
    }

    // Landmarks & Easter eggs.
    for (const lm of LANDMARKS) {
      const p = worldToCanvas(lm.x, lm.z, w, h);
      const found = discovered.has(lm.id);
      if (!fullMode && !found && lm.kind !== 'peak' && lm.kind !== 'station') continue;
      ctx.beginPath();
      ctx.arc(p.u, p.v, fullMode ? (found ? 6.5 : 5) : 3.2, 0, Math.PI * 2);
      if (found) {
        ctx.fillStyle = lm.kind === 'cave' ? '#58eaff' : lm.kind === 'egg' ? '#ffcf5c' : '#8affde';
      } else {
        ctx.fillStyle = 'rgba(20, 42, 60, 0.72)';
      }
      ctx.fill();
      if (fullMode) {
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = found ? '#0c2330' : 'rgba(220,240,255,0.75)';
        ctx.stroke();
        ctx.fillStyle = found ? '#ffffff' : 'rgba(225,240,255,0.85)';
        ctx.font = found ? 'bold 11px system-ui, sans-serif' : 'bold 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(8,22,34,0.9)';
        ctx.shadowBlur = 4;
        ctx.fillText(found ? lm.name : '?', p.u, p.v - 10);
        ctx.shadowBlur = 0;
      }
    }

    // Compass rose hint on full map.
    if (fullMode) {
      ctx.fillStyle = 'rgba(240,250,255,0.85)';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('N', w * 0.5, 22);
      ctx.fillText('S', w * 0.5, h - 10);
      ctx.fillText('W', 18, h * 0.5 + 5);
      ctx.fillText('E', w - 18, h * 0.5 + 5);
    }

    // Player chevron arrow.
    const me = worldToCanvas(px, pz, w, h);
    ctx.save();
    ctx.translate(me.u, me.v);
    ctx.rotate(heading);
    ctx.fillStyle = '#ff4b5c';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, fullMode ? -10 : -7);
    ctx.lineTo(fullMode ? 6.5 : 4.5, fullMode ? 7.5 : 5.5);
    ctx.lineTo(0, fullMode ? 4 : 2.8);
    ctx.lineTo(fullMode ? -6.5 : -4.5, fullMode ? 7.5 : 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  return { drawOverlay, worldToCanvas, canvasToWorld };
}
