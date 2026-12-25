import * as THREE from 'three/webgpu';
import { normalWorld, positionWorld, uniform } from 'three/tsl';

/** What burns or sparks in one room, the strongest two: where, and its colour and strength. In `userData.hearth` of whatever it lights. */
export type Hearth = { at: THREE.Vector3; tint: THREE.Color }[];
export const noHearth = (): Hearth => [0, 1].map(() => ({ at: new THREE.Vector3(0, -99, 0), tint: new THREE.Color(0, 0, 0) }));

const NOWHERE = new THREE.Vector3(0, -99, 0);
const NOTHING = new THREE.Color(0, 0, 0);
const of = (object: THREE.Object3D | null | undefined, k: number) => (object?.userData.hearth as Hearth | undefined)?.[k];
const shade = new THREE.Vector3();
const burning = [0, 1].map((k) => ({
  at: uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => of(object, k)?.at ?? NOWHERE),
  tint: uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => {
    const { r, g, b } = of(object, k)?.tint ?? NOTHING;
    return shade.set(r, g, b);
  }),
}));

/** The light of it on a wall. Done by hand, because a real light would shine through to the rooms on either side. */
export function hearthLight(): THREE.Node<'vec3'> {
  const lights = burning.map(({ at, tint }) => {
    const to = at.sub(positionWorld);
    const far = to.dot(to);
    const facing = normalWorld.dot(to.div(far.add(0.0001).sqrt())).mul(0.75).add(0.25).max(0);
    return tint.mul(facing).div(far.add(0.35)).mul(1.15);
  });
  return lights[0]!.add(lights[1]!);
}
