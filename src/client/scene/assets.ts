import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** Everything the scripts in art/ make, loaded before the first frame. */
export interface Assets {
  /** The whole fixed room, one mesh. */
  room: THREE.BufferGeometry;
  /** Movable pieces by name. */
  props: Map<string, THREE.BufferGeometry>;
  /** Baked light for the room, stored as the square root of light / 2. */
  light: THREE.Texture;
  /** Brush strokes along the grain, and short dabs. See art/brushes.py for the channels. */
  grain: THREE.Texture;
  dabs: THREE.Texture;
}

async function geometries(name: string): Promise<Map<string, THREE.BufferGeometry>> {
  const { scene } = await new GLTFLoader().loadAsync(`/models/${name}.glb`);
  const found = new Map<string, THREE.BufferGeometry>();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) found.set(o.name, o.geometry);
  });
  return found;
}

async function picture(name: string, set: (t: THREE.Texture) => void): Promise<THREE.Texture> {
  const texture = await new THREE.TextureLoader().loadAsync(`/textures/${name}.webp`);
  texture.colorSpace = THREE.NoColorSpace;
  set(texture);
  return texture;
}

export async function loadAssets(): Promise<Assets> {
  const brush = (t: THREE.Texture) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  };
  const [room, props, light, grain, dabs] = await Promise.all([
    geometries('room'), geometries('props'),
    // Models count texture rows from the top.
    picture('room-light', (t) => { t.flipY = false; t.anisotropy = 4; }),
    picture('brush-grain', brush), picture('brush-dabs', brush),
  ]);
  return { room: room.get('room')!, props, light, grain, dabs };
}
