import * as THREE from 'three/webgpu';
import { type GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TUNING } from '../../tuning.ts';

/** Everything the scripts in art/ make, loaded before the first frame. */
export interface Assets {
  /** The whole fixed room, one mesh. */
  room: THREE.BufferGeometry;
  /** Movable pieces by name. */
  props: Map<string, THREE.BufferGeometry>;
  /** One rigged goblin for each of the crew's looks. Clone, never add directly. */
  goblins: THREE.Object3D[];
  /** Every goblin movement by name. See art/moves.py. */
  moves: Map<string, THREE.AnimationClip>;
  /** Baked light for the room, stored as the square root of light / 2. */
  light: THREE.Texture;
  /** Brush strokes along the grain, and short dabs. See art/brushes.py for the channels. */
  grain: THREE.Texture;
  dabs: THREE.Texture;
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
  const position = new Float32Array(packed.count * 3);
  const step = size / 65535;
  for (let i = 0; i < packed.count; i++) {
    position[i * 3] = low[0] + packed.getX(i) * step;
    position[i * 3 + 1] = low[1] + packed.getY(i) * step;
    position[i * 3 + 2] = low[2] + packed.getZ(i) * step;
  }
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.computeBoundingBox();
  g.computeBoundingSphere();
}

async function geometries(name: string): Promise<Map<string, THREE.BufferGeometry>> {
  const { scene } = await model(name);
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

export async function loadAssets(): Promise<Assets> {
  const brush = (t: THREE.Texture) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  };
  const [room, props, goblins, moves, light, grain, dabs] = await Promise.all([
    geometries('room'), geometries('props'),
    Promise.all(Array.from({ length: TUNING.crew.max }, async (_, i) => (await model(`goblin-${i}`)).scene)),
    model('goblin-moves'),
    // Models count texture rows from the top.
    picture('room-light', (t) => { t.flipY = false; t.anisotropy = 4; }),
    picture('brush-grain', brush), picture('brush-dabs', brush),
  ]);
  return {
    room: room.get('room')!, props, goblins, light, grain, dabs,
    moves: new Map(moves.animations.map((clip) => [clip.name, clip])),
  };
}
