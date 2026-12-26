import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bowGlass, bowSpot } from '../src/client/scene/bow.ts';
import { halfAt } from '../src/sim/hull.ts';
import { HELM, SUB } from '../src/sim/level.ts';
import { SPOTS } from '../src/sim/ticks.ts';

const { bow, x1 } = HELM;

test('the glass nose joins up all the way round, just outside where goblins can be', () => {
  for (const y of [bow.y0, 1, bow.y1]) {
    for (const corner of [1, 2]) assert.ok(bowSpot(corner - 1e-6, y, 0.05, x1, bow.x0).distanceTo(bowSpot(corner + 1e-6, y, 0.05, x1, bow.x0)) < 0.001);
    for (const u of [0.2, 0.7, 2.4]) {
      const p = bowSpot(u, y, 0.05, x1, bow.x0);
      assert.ok(Math.abs(p.z) > halfAt(p.x, y), 'it is outside the hull');
    }
  }
});

test('its panes face the room from inside and the sea from outside', () => {
  for (const [outward, way] of [[false, -1], [true, 1]] as const) {
    const { position, normal } = bowGlass(0.05, x1, bow, outward).attributes;
    for (let i = 0; i < position!.count; i++) assert.ok((position!.getX(i) - 8) * normal!.getX(i) * way + position!.getZ(i) * normal!.getZ(i) * way > 0);
  }
});

test('nothing springs a leak or takes a bite where there is glass', () => {
  for (const p of SUB.panels) assert.ok(p.x1 < bow.x0 - 0.1);
  for (const s of SPOTS) assert.ok(s.x < bow.x0 - 1);
});
