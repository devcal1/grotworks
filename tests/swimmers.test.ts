/** Divers as they are seen through the windows. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Swimmers } from '../src/client/scene/swimmers.ts';
import { launch, MIDDLE } from '../src/sim/craft.ts';

test('what is outside stays put when the sub is level, and keeps level when she leans', () => {
  const swimmers = new Swimmers(new THREE.Material(), 2);
  const at = () => new THREE.Vector3(4, 1, -12);
  const craft = { ...launch(), x: 300, y: -60, z: 40, heading: 0.7 };
  swimmers.tip(craft, 0, 0);
  assert.ok(swimmers.lean(at()).distanceTo(at()) < 1e-6);

  const [roll, pitch] = [0.08, -0.05];
  swimmers.tip(craft, roll, pitch);
  const v = swimmers.lean(at()).sub(new THREE.Vector3(MIDDLE.x, MIDDLE.y, MIDDLE.z));
  // What `upright` in porthole.ts does to a line of sight, which has to undo it, or divers would slide about against the rock.
  const back = new THREE.Vector3(v.x - v.y * pitch, v.y + v.x * pitch - v.z * roll, v.z + v.y * roll);
  const true_ = at().sub(new THREE.Vector3(MIDDLE.x, MIDDLE.y, MIDDLE.z));
  assert.ok(back.distanceTo(true_) < 0.1, `${back.distanceTo(true_)} metres out`);
});
