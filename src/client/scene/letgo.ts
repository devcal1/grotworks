import * as THREE from 'three/webgpu';

/**
 * Take something out of its scene for good. The renderer keeps what it worked out for every single thing it has ever drawn,
 * and the thing with it, until told that it is finished with. What it was made of may be shared, and is left alone.
 */
export function letGo(thing: THREE.Object3D): void {
  thing.removeFromParent();
  // The event is there in three.js, but its types only know of it for materials and geometry.
  thing.traverse((o) => (o as unknown as THREE.EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' }));
}
