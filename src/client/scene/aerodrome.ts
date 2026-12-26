/** Where the *Flying Fortnight* sets out from and tries to come back to: a wooden runway on the edge of a cliff. In the world's coordinates, in plain shapes. */
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, fract, mix, normalWorld, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { RUNWAY } from '../../sim/flight.ts';
import { through } from './cityscape.ts';
import { shade } from './heights.ts';
import { noiseTexture } from './noise.ts';

const { edge, long, half, high } = RUNWAY;
/** The grass is a little below the boards, or from far off the two would flicker. */
const GRASS = high - 0.8;

/** The high ground, whose edge is ragged everywhere but under the end of the runway. */
function cliff(): THREE.BufferGeometry {
  const [at, index]: [number[], number[]] = [[], []];
  const many = 260;
  const wobble = (z: number) => {
    const clear = Math.min(1, Math.max(0, (Math.abs(z) - half - 6) / 60));
    return clear * (Math.sin(z / 37) * 9 + Math.sin(z / 91 + 1) * 24 + Math.sin(z / 410 + 2) * 70 + 40);
  };
  for (let i = 0; i <= many; i++) {
    // Close together near the runway, and far apart where nobody goes.
    const t = (i / many) * 2 - 1;
    const z = Math.sign(t) * (Math.abs(t) * 260 + Math.abs(t) ** 5 * 26000);
    const lip = edge - wobble(z);
    const foot = 34 + 16 * Math.sin(z / 53);
    for (const [x, y] of [[-32000, GRASS], [lip - 5, GRASS], [lip, GRASS - 5], [lip + foot * 0.35, high * 0.55], [lip + foot * 0.6, high * 0.25], [lip + foot * 1.7, -2]] as const) at.push(x, y, z);
  }
  for (let i = 0; i < many; i++) for (let k = 0; k < 5; k++) {
    const [a, b] = [i * 6 + k, (i + 1) * 6 + k];
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

export function buildAerodrome(): THREE.Group {
  const group = new THREE.Group();
  const p = positionWorld;
  const land = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
  const [broad, grain, fine] = [310, 47, 7].map((n) => texture(noiseTexture(), p.xz.div(n))) as [THREE.TextureNode, THREE.TextureNode, THREE.TextureNode];
  const grass = mix(vec3(0.2, 0.26, 0.08), vec3(0.4, 0.36, 0.13), smoothstep(0.35, 0.65, broad.r)).mul(grain.b.mul(0.5).add(fine.b.mul(0.35)).add(0.55));
  // In beds, one on top of another.
  const beds = texture(noiseTexture(), vec2(p.z.div(140), p.y.div(26)));
  const rock = mix(vec3(0.24, 0.17, 0.14), vec3(0.52, 0.41, 0.31), beds.r).mul(texture(noiseTexture(), vec2(p.z.div(19), p.y.div(9))).b.mul(0.6).add(0.65));
  land.colorNode = mix(rock, grass, smoothstep(0.75, 0.9, normalWorld.y.abs())).mul(shade(p));
  land.outputNode = through();
  const ground = new THREE.Mesh(cliff(), land);

  /** Boxes with a colour each, in one mesh. */
  const [at, tints]: [number[], number[]] = [[], []];
  const block = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: string) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).toNonIndexed();
    const { r, g: green, b } = new THREE.Color(colour);
    at.push(...g.getAttribute('position').array);
    for (let i = 0; i < 36; i++) tints.push(r, green, b);
  };
  const boards = '#8d7050';
  block(edge - long, high - 1.2, -half, edge + 9, high, half, boards);
  // The end sticks out over nothing, on props.
  for (const z of [-half + 2, 0, half - 2]) for (const x of [edge - 6, edge + 7]) block(x - 0.5, high - 34, z - 0.5, x + 0.5, high - 1, z + 0.5, '#5a4a3a');
  // White at the edges and down the middle, and lanterns on posts.
  for (const z of [-half + 0.7, half - 0.7]) block(edge - long, high, z - 0.25, edge + 9, high + 0.04, z + 0.25, '#d8ccb0');
  for (let x = edge - long + 12; x < edge; x += 24) block(x, high, -0.3, x + 11, high + 0.04, 0.3, '#d8ccb0');
  for (let x = edge - long; x <= edge + 1; x += 31) for (const z of [-half - 1, half + 1]) {
    block(x - 0.12, GRASS, z - 0.12, x + 0.12, high + 1.5, z + 0.12, '#4a3a2c');
    block(x - 0.3, high + 1.5, z - 0.3, x + 0.3, high + 2.1, z + 0.3, '#ffb54a');
  }
  // A shed for her, a hut for whoever watches, and a pole with a sock on it.
  const shed = edge - long - 46;
  for (const z of [-22, 22]) block(shed - 34, GRASS, z - 0.6, shed, high + 11, z + 0.6, '#6b5138');
  for (let i = 0; i < 7; i++) { const w = 24 * Math.cos((i / 7) * 1.45); block(shed - 35, high + 11 + i * 1.5, -w, shed + 1, high + 12.6 + i * 1.5, w, i % 2 ? '#6d3d2e' : '#7a4634'); }
  block(shed - 34, GRASS, -22, shed - 33, high + 12, 22, '#5d4731');
  block(edge - 420, GRASS, half + 16, edge - 408, high + 5, half + 26, '#7d6246');
  block(edge - 422, high + 5, half + 14, edge - 406, high + 6.4, half + 28, '#7a4634');
  block(edge - 90.2, GRASS, -half - 14.2, edge - 89.8, high + 9, -half - 13.8, '#d8ccb0');
  for (let i = 0; i < 4; i++) block(edge - 92.4 - i * 2.4, high + 8 - i * 0.35, -half - 14.7 + i * 0.12, edge - 90 - i * 2.4, high + 9 - i * 0.4, -half - 13.3 - i * 0.12, i % 2 ? '#d8ccb0' : '#b8402e');
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('tone', new THREE.Float32BufferAttribute(tints, 3));
  g.computeVertexNormals();
  const built = new THREE.MeshLambertNodeMaterial();
  const tone = attribute<'vec3'>('tone', 'vec3');
  const seam = smoothstep(0.03, 0.09, fract(p.x.div(0.9))).mul(0.35).add(0.65);
  // Too fine to be seen from any way off, where it would only crawl.
  const near = smoothstep(260, 60, p.sub(cameraPosition).length());
  const lamp = smoothstep(0.9, 0.98, tone.x);
  built.colorNode = tone.mul(mix(float(0.86), seam, near)).mul(texture(noiseTexture(), p.xz.div(vec2(3.1, 11))).b.mul(0.4).add(0.8)).mul(shade(p));
  built.emissiveNode = tone.mul(lamp).mul(3.5);
  built.outputNode = through();
  group.add(ground, new THREE.Mesh(g, built));
  for (const mesh of group.children) mesh.frustumCulled = false;
  return group;
}
