/** The trial of the bomber's explosions, at /bombing.html on the dev server. Pictures and speeds are taken of it by scripts/bang.ts. */
import * as THREE from 'three/webgpu';
import { type Blast, SOUND } from './scene/blasts.ts';
import { CLOUDS } from './scene/heights.ts';
import { Overcity } from './scene/overcity.ts';

const asked = new URLSearchParams(location.search);
const canvas = document.querySelector('canvas')!;
const note = document.querySelector('p')!;
const renderer = new THREE.WebGPURenderer({ canvas, forceWebGL: asked.has('webgl'), powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping;
await renderer.init();
const size = () => {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
};
size();
const camera = new THREE.PerspectiveCamera(75, 1, 2, 60000);
camera.rotation.order = 'YXZ';
const over = new Overcity(renderer, camera);
addEventListener('resize', () => { size(); over.fit(); });

/** Straight ahead and a little down, going round the city. */
const look = { yaw: 0, pitch: -0.62, scope: false };
const place = (clock: number) => {
  const a = clock * 0.035;
  camera.position.set(Math.cos(a) * 1250, CLOUDS.fly, Math.sin(a) * 1250);
  if (look.scope) {
    camera.position.multiplyScalar(0.4).setY(CLOUDS.fly);
    camera.fov = 26;
    camera.rotation.set(-Math.PI / 2 + 0.0001, -a, 0);
  } else {
    camera.fov = 75;
    camera.rotation.set(look.pitch, Math.PI / 2 - a + look.yaw, 0);
  }
  over.scope.value = look.scope ? 1 : 0;
  camera.updateProjectionMatrix();
};

const trial = {
  over, camera, renderer,
  /** Set to hold everything still at one moment, for pictures. */
  clock: null as number | null,
  /** Set to put the camera somewhere: at, looking at, and how many degrees it sees. */
  still: null as null | { at: [number, number, number]; to: [number, number, number]; wide?: number; scope?: boolean },
  bang: (b: Partial<Blast> & { x: number; z: number; at: number }) => over.bang({ seed: Math.random(), big: 1, ...b }),
  frame(clock: number) {
    // Outside the browser's own loop, three.js has to be told that this is a new frame.
    if (asked.has('held')) (renderer as unknown as { _nodes: { nodeFrame: { update(): void } } })._nodes.nodeFrame.update();
    if (this.still) {
      const { at, to, wide, scope } = this.still;
      camera.fov = wide ?? 75;
      camera.position.set(...at);
      camera.lookAt(...to);
      over.scope.value = scope ? 1 : 0;
      camera.updateProjectionMatrix();
    } else place(clock);
    // The shock of each lifts her and rocks her, when it gets this far.
    for (const b of over.blasts) {
      const since = clock - b.at - Math.hypot(b.x - camera.position.x, camera.position.y, b.z - camera.position.z) / SOUND;
      if (since < 0 || since > 4) continue;
      const kick = Math.exp(-since * 1.9) * b.big;
      camera.rotateZ(0.03 * kick * Math.sin(since * 9));
      camera.rotateX(0.018 * kick * Math.sin(since * 13));
      camera.position.y += 7 * kick * Math.sin(since * 4);
    }
    over.draw(clock);
  },
  ready: false,
};
export type Trial = typeof trial;
Object.assign(window, { trial });

if (!asked.has('held')) {
  const { boom, listening } = await import('./boom.ts');
  note.textContent = 'Click: drop a bomb there. Space: eight at once. T: bomb sight. Drag: look round. R: mend the city.';
  const ahead = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let [now, from] = [20, performance.now()];
  let moved = 0;
  const drop = (x: number, z: number, wait: number) => {
    const at = now + wait;
    trial.bang({ x, z, at });
    boom(wait, camera.position.distanceTo(new THREE.Vector3(x, 0, z)));
  };
  canvas.addEventListener('pointerdown', () => { moved = 0; listening(); });
  canvas.addEventListener('pointermove', (e) => {
    if (!e.buttons) return;
    moved += Math.abs(e.movementX) + Math.abs(e.movementY);
    look.yaw += e.movementX * 0.003;
    look.pitch = Math.max(-1.55, Math.min(1.2, look.pitch + e.movementY * 0.003));
  });
  canvas.addEventListener('pointerup', (e) => {
    if (moved > 6) return;
    ahead.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera);
    const at = ahead.ray.intersectPlane(ground, new THREE.Vector3());
    if (at) drop(at.x, at.z, 0.6);
  });
  addEventListener('keydown', (e) => {
    listening();
    if (e.key === 't') look.scope = !look.scope;
    if (e.key === 'r') over.mend();
    if (e.key === ' ' && !e.repeat) for (let i = 0; i < 8; i++) drop(Math.random() * 1500 - 750, Math.random() * 1500 - 750, 0.5 + i * 0.35);
  });
  renderer.setAnimationLoop(() => {
    const t = performance.now();
    now += Math.min(0.1, (t - from) / 1000);
    from = t;
    trial.frame(now);
  });
}
trial.ready = true;
