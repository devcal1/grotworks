import * as THREE from 'three/webgpu';
import type { Level } from '../../sim/level.ts';
import type { Assets } from './assets.ts';
import { paintedMaterial, wetLine } from './painted.ts';

/** The room as built by art/room.py, plus the parts of it that move. */
export function buildRoom(level: Level, assets: Assets, live: THREE.Light[]): { group: THREE.Group; wheel: THREE.Object3D } {
  const group = new THREE.Group();
  const shell = new THREE.Mesh(assets.room, paintedMaterial(assets, { live }));
  shell.castShadow = shell.receiveShadow = true;
  group.add(shell);

  const { wheel: hub, water } = level.fittings;
  const wheel = new THREE.Mesh(assets.props.get('wheel')!, paintedMaterial(assets));
  wheel.castShadow = wheel.receiveShadow = true;
  wheel.position.set(hub.x, hub.y, hub.z);
  group.add(wheel);
  wetLine.value = water.y;
  return { group, wheel };
}
