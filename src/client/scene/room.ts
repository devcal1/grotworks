import * as THREE from 'three/webgpu';
import type { HELM } from '../../sim/level.ts';
import type { Assets } from './assets.ts';
import { paintedMaterial } from './painted.ts';
import { glowMaterial } from './quarters.ts';
import { roomLayer } from './sight.ts';

/** The helm as built by art/room.py, plus the parts of it that move. */
export function buildHelm(helm: typeof HELM, assets: Assets, live: THREE.Light[]): { group: THREE.Group; wheel: THREE.Object3D } {
  const group = new THREE.Group();
  const made = assets.rooms.get('helm')!;
  const shell = new THREE.Mesh(made.shell, paintedMaterial(assets, { baked: { live, light: made.light } }));
  shell.castShadow = shell.receiveShadow = true;
  const glow = new THREE.Mesh(made.glow!, glowMaterial());
  for (const m of [shell, glow]) m.layers.set(roomLayer(0));
  group.add(shell, glow);

  const { wheel: hub } = helm.fittings;
  const wheel = new THREE.Mesh(assets.props.get('wheel')!, paintedMaterial(assets));
  wheel.castShadow = wheel.receiveShadow = true;
  wheel.position.set(hub.x, hub.y, hub.z);
  group.add(wheel);
  return { group, wheel };
}
