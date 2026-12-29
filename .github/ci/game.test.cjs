const test = require('node:test');
const assert = require('node:assert/strict');
const terrain = import('../../js/terrain.js');

test('summit and gondola endpoints are inside the mountain and each lift ascends', async () => {
  const { H, SUMMIT_POS, TARGET_SUMMIT_ALT, GONDOLA_LINES, isInsideMassif } = await terrain;
  assert.ok(isInsideMassif(SUMMIT_POS.x, SUMMIT_POS.z));
  assert.ok(Math.abs(H(SUMMIT_POS.x, SUMMIT_POS.z) - TARGET_SUMMIT_ALT) < 1);
  assert.ok(GONDOLA_LINES.length > 0);
  for (const { ax, az, bx, bz, id } of GONDOLA_LINES) {
    assert.ok(isInsideMassif(ax, az) && isInsideMassif(bx, bz), id);
    assert.ok(H(bx, bz) > H(ax, az), id);
  }
});

test('the frozen lake has level ice and no downhill acceleration', async () => {
  const { FROZEN_LAKE: lake, H, LAKE_ALT, gradeAt, isOnLake, snowType } = await terrain;
  for (const offset of [-0.2, 0, 0.2]) {
    const x = lake.x + lake.rx * offset;
    const z = lake.z;
    assert.ok(isOnLake(x, z));
    assert.equal(snowType(x, z), '凍結湖');
    assert.ok(Math.abs(H(x, z) - LAKE_ALT) < 1e-6);
    const { gx, gz } = gradeAt(x, z);
    assert.ok(Math.hypot(gx, gz) < 1e-6);
  }
});
