import * as THREE from 'three/webgpu';
import { opening } from '../../sim/level.ts';
import { DECKS, SHIP } from '../../sim/ship.ts';
import type { Assets } from './assets.ts';
import { buildLadders, glowMaterial } from './quarters.ts';

/** One of the two sailing ships: which of the models in tackle.glb are hers, and what her sail is made of. */
export interface Livery { whose: 'our' | 'their'; sail: string; /** An old wreck mended with whatever came to hand? */ patched?: boolean }
export const OURS: Livery = { whose: 'our', sail: '#d6bb83', patched: true };
/** Tidy, painted and smug. */
export const THEIRS: Livery = { whose: 'their', sail: '#efece0' };

const DRY = { y: -100 };

/** Something that moves aboard, as art/tackle.py built it. */
export function piece(assets: Assets, name: string, painted: THREE.Material, shadow = true): THREE.Mesh {
  const mesh = new THREE.Mesh(assets.tackle.get(name)!, painted);
  mesh.castShadow = mesh.receiveShadow = shadow;
  mesh.userData.wet = DRY;
  return mesh;
}

/** A ship's hull, decks and standing rigging. `shut` closes her ports, covers and door, for when nobody is aboard. */
export function hullOf(assets: Assets, look: Livery, painted: THREE.Material, { shut = false, glow = glowMaterial() }: { shut?: boolean; glow?: THREE.Material } = {}): THREE.Group {
  const made = assets.ships[look.whose];
  const group = new THREE.Group();
  group.add(new THREE.Mesh(made.get('hull')!, painted), new THREE.Mesh(made.get('glow')!, glow));
  if (!shut) return group;
  const closed = made.get('shut');
  if (closed) group.add(new THREE.Mesh(closed, painted));
  group.add(bowGun(assets, look, painted));
  return group;
}

/** The harpoon gun in her bow, pointing ahead, for wherever nobody is going to touch it. */
export function bowGun(assets: Assets, look: Livery, painted: THREE.Material): THREE.Mesh {
  const gun = piece(assets, `${look.whose}_harpoon_gun`, painted, false);
  gun.position.set(SHIP.bowgun.x, SHIP.bowgun.y, SHIP.bowgun.z);
  gun.rotation.y = Math.PI / 2;
  return gun;
}

/** Her ladders, and linings for the holes they come up through. */
export function shipLadders(painted: THREE.Material): THREE.Mesh {
  const holes = SHIP.ladders.slice(1, 3).map((l) => opening([1, 1], l, DECKS.top));
  return buildLadders({ ladders: SHIP.ladders, openings: [...SHIP.openings, ...holes] }, painted);
}
