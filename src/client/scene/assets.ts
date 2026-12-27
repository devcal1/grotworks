import * as THREE from 'three/webgpu';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SUB } from '../../sim/level.ts';
import { SHIP } from '../../sim/ship.ts';
import { FACES } from '../../sim/guise.ts';

/** Everything the scripts in art/ make, loaded before the first frame. */
export interface Assets {
  /** Every room by its name in level.ts, as art/room.py and art/cabin.py built it. */
  rooms: Map<string, Cabin>;
  /** The two sailing ships from outside, by art/ship.py: `hull`, what glows on it, and what shuts her holes. */
  ships: Record<'our' | 'their', Map<string, THREE.BufferGeometry>>;
  /** What moves on them. See art/tackle.py. */
  tackle: Map<string, THREE.BufferGeometry>;
  /** Movable pieces by name. */
  props: Map<string, THREE.BufferGeometry>;
  /** What hangs on the outside of the sub, and the lamps among it. */
  rigging: Map<string, THREE.BufferGeometry>;
  /** What the race passes: buoys and the far light, the wreck, and the gnomes in pieces. See art/marks.py, art/wreckage.py and art/gnomes.py. */
  marks: Map<string, THREE.BufferGeometry>;
  wreckage: Map<string, THREE.BufferGeometry>;
  gnomes: Map<string, THREE.BufferGeometry>;
  /** Where the sub goes: the ship on the shelf, and one of each thing that grows or creeps on the sea floor. See art/hulk.py and art/growth.py. */
  hulk: Map<string, THREE.BufferGeometry>;
  /** The other two places it goes. See art/sunk.py. */
  sump: Map<string, THREE.BufferGeometry>;
  kettles: Map<string, THREE.BufferGeometry>;
  growth: Map<string, THREE.BufferGeometry>;
  /** The hunter in the pieces it moves in, and what stands past the trench. See art/monsters.py. */
  hunter: Map<string, THREE.BufferGeometry>;
  giant: Map<string, THREE.BufferGeometry>;
  /** What stands about in the sailing wing, and its bulbs. See art/wing.py. */
  wing: Map<string, THREE.BufferGeometry>;
  /** And in the flying wing. See art/field.py. */
  field: Map<string, THREE.BufferGeometry>;
  /** The aeroplane from outside, and what of her moves. Her rooms are in `rooms`, as air-flight and so on. See art/plane.py and art/air.py. */
  plane: Map<string, THREE.BufferGeometry>;
  /** What the gnomes send after her, and their airship. See art/flyers.py. */
  flyers: Map<string, THREE.BufferGeometry>;
  decorum: Map<string, THREE.BufferGeometry>;
  /** One goblin for each face: its skeleton, to be cloned, and its parts by name. See body.ts and art/goblin.py. */
  goblins: { root: THREE.Object3D; parts: Map<string, THREE.BufferGeometry> }[];
  /** Hair and hats, and the diving suit, for any of them. */
  heads: Map<string, THREE.BufferGeometry>;
  suit: Map<string, THREE.BufferGeometry>;
  /** Every goblin movement by name. See art/moves.py. */
  moves: Map<string, THREE.AnimationClip>;
  /** Brush strokes along the grain, and short dabs. See art/brushes.py for the channels. */
  grain: THREE.Texture;
  dabs: THREE.Texture;
}

/** A room and everything fixed in it. */
export interface Cabin {
  shell: THREE.BufferGeometry;
  /** Flames, bulbs and glass that shine by themselves. */
  glow?: THREE.BufferGeometry;
  /** Baked light, stored as the square root of light / 2. */
  light: THREE.Texture;
  /** What the fire under the boiler adds to it when it roars. */
  fire?: THREE.Texture;
  /** What comes in from outside by day, on the ship, for the weather to dim. */
  day?: THREE.Texture;
  /** Window glass. */
  pane?: THREE.BufferGeometry;
}

async function cabin(name: string, afloat = false): Promise<Cabin> {
  // Models count texture rows from the top.
  const baked = (what: string) => picture(what, (t) => { t.flipY = false; t.anisotropy = 4; });
  const file = name === 'helm' ? 'room' : name;
  const [made, light, more] = await Promise.all([geometries(file), baked(`${file}-light`), afloat || name === 'engine' ? baked(`${file}-light-fire`) : undefined]);
  return { shell: made.get('room')!, glow: made.get('glow'), pane: made.get('pane'), light, [afloat ? 'day' : 'fire']: more };
}

async function model(name: string): Promise<GLTF> {
  const gltf = await new GLTFLoader().loadAsync(`/models/${name}.glb`);
  gltf.scene.traverse((o) => {
    if (o instanceof THREE.Mesh) unpack(o.geometry);
  });
  return gltf;
}

/** Models store positions as whole steps across their longest side. See art/grot/pack.py. */
function unpack(g: THREE.BufferGeometry): void {
  const { low, size } = g.userData as { low: [number, number, number]; size: number };
  const packed = g.getAttribute('position');
  // Straight out of the file's own numbers. Asking for them one at a time took a third of a second in all.
  const [from, stride, first] = packed instanceof THREE.InterleavedBufferAttribute ? [packed.data.array, packed.data.stride, packed.offset] : [packed.array, packed.itemSize, 0];
  const position = new Float32Array(packed.count * 3);
  const step = size / 65535;
  const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let k = 0; k < 3; k++) {
    let [least, most] = [Infinity, -Infinity];
    for (let i = 0, a = first + k, b = k; i < packed.count; i++, a += stride, b += 3) {
      const v = position[b] = low[k]! + from[a]! * step;
      if (v < least) least = v;
      if (v > most) most = v;
    }
    [min[k], max[k]] = [least, most];
  }
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  const box = g.boundingBox = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
  const middle = box.getCenter(new THREE.Vector3());
  let far = 0;
  for (let b = 0; b < position.length; b += 3) far = Math.max(far, (position[b]! - middle.x) ** 2 + (position[b + 1]! - middle.y) ** 2 + (position[b + 2]! - middle.z) ** 2);
  g.boundingSphere = new THREE.Sphere(middle, Math.sqrt(far));
}

async function geometries(name: string): Promise<Map<string, THREE.BufferGeometry>> {
  return partsOf((await model(name)).scene);
}

function partsOf(scene: THREE.Object3D): Map<string, THREE.BufferGeometry> {
  const found = new Map<string, THREE.BufferGeometry>();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) found.set(o.name, o.geometry);
  });
  return found;
}

async function picture(name: string, set: (t: THREE.Texture) => void): Promise<THREE.Texture> {
  const texture = new THREE.Texture();
  set(texture);
  // Decoded away from the main thread, already the right way up: doing it on first use held up the first frame.
  const loader = new THREE.ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', imageOrientation: texture.flipY ? 'flipY' : 'from-image' });
  texture.image = await loader.loadAsync(`/textures/${name}.webp`);
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Tells `onProgress` how much has come, 0 to 1. */
export async function loadAssets(onProgress: (part: number) => void): Promise<Assets> {
  // Every file is asked for at once, so the count of them is right from the first to arrive.
  THREE.DefaultLoadingManager.onProgress = (_, done, all) => onProgress(done / all);
  const brush = (t: THREE.Texture) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  };
  const [rooms, ours, theirs, tackle, props, rigging, marks, wreckage, gnomes, wing, field, plane, flyers, decorum, hulk, sump, kettles, growth, hunter, giant, goblins, heads, suit, moves, grain, dabs] = await Promise.all([
    Promise.all([...SUB.rooms.map(async ({ name }) => [name, await cabin(name)] as const), ...SHIP.rooms.filter((r) => r.name !== 'deck').map(async ({ name }) => [name, await cabin(name, true)] as const), ...['air-flight', 'air-bay', 'air-wings', 'air-works', 'air-tail'].map(async (name) => [name, await cabin(name, true)] as const)]),
    geometries('ship-ours'), geometries('ship-theirs'), geometries('tackle'), geometries('props'), geometries('rigging'),
    geometries('marks'), geometries('wreckage'), geometries('gnomes'), geometries('wing'), geometries('field'), geometries('plane'), geometries('flyers'), geometries('decorum'), geometries('hulk'), geometries('sump'), geometries('kettles'), geometries('growth'), geometries('hunter'), geometries('giant'),
    Promise.all(FACES.map(async (_, i) => {
      const { scene: root } = await model(`goblin-${i}`);
      return { root, parts: partsOf(root) };
    })),
    geometries('goblin-heads'), geometries('goblin-suit'),
    model('goblin-moves'),
    picture('brush-grain', brush), picture('brush-dabs', brush),
  ]);
  return {
    rooms: new Map(rooms), ships: { our: ours, their: theirs }, tackle, props, rigging, marks, wreckage, gnomes, wing, field, plane, flyers, decorum, hulk, sump, kettles, growth, hunter, giant, goblins, heads, suit, grain, dabs,
    moves: new Map(moves.animations.map((clip) => [clip.name, clip])),
  };
}
