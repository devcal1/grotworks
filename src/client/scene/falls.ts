import * as THREE from 'three/webgpu';
import {
  attribute, cameraProjectionMatrix, color, cos, float, fract, max, mix, modelViewMatrix, positionGeometry, sin, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import type { Level, Opening } from '../../sim/level.ts';
import { brimming, covered } from '../../sim/water.ts';
import { noiseTexture } from './noise.ts';

const DROPS = 160;
/** Points down each curtain, and round each side of the hole. */
const [ROWS, COLUMNS] = [12, 6];

interface Pour { amount: number; drop: number }
const time = uniform(0);
const each = (key: keyof Pour) => uniform(0).onObjectUpdate(({ object }) => (object?.userData.pour as Pour | undefined)?.[key] ?? 0);
const amount = each('amount');
const drop = each('drop');

/** Water pouring down the holes that ladders go through, and bursting on whatever is below. */
export class Falls {
  readonly group = new THREE.Group();
  private readonly level: Level;
  private readonly each: { opening: Opening; curtain: THREE.Mesh; splash: THREE.Mesh; pour: Pour; shape: string }[];

  constructor(level: Level) {
    this.level = level;
    const [curtains, splashes, drops] = [curtainMaterial(), splashMaterial(), dropGeometry()];
    this.each = level.openings.filter((o) => o.rooms[0] !== o.rooms[1]).map((opening) => {
      const pour = { amount: 0, drop: 1 };
      const curtain = new THREE.Mesh(curtainGeometry(), curtains);
      const splash = new THREE.Mesh(drops, splashes);
      splash.position.set((opening.x0 + opening.x1) / 2, 0, (opening.z0 + opening.z1) / 2);
      for (const mesh of [curtain, splash]) {
        mesh.userData = { pour };
        mesh.frustumCulled = false;
        mesh.renderOrder = 6;
        this.group.add(mesh);
      }
      return { opening, curtain, splash, pour, shape: '' };
    });
  }

  update(now: number, levels: number[], open: boolean[], heightIn: (room: number, x: number, z: number) => number, diver: boolean): void {
    time.value = now;
    for (const f of this.each) {
      const { opening: o, pour } = f;
      const [x, z] = [(o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2];
      const deep = heightIn(o.rooms[1], x, z) - o.y1;
      const running = !diver && deep > 0.004 && !brimming(this.level, levels, o) && !covered(this.level, open, o);
      f.curtain.visible = f.splash.visible = running;
      if (!running) continue;
      const bottom = heightIn(o.rooms[0], x, z);
      pour.amount = Math.min(1, 0.12 + deep * 2.2);
      pour.drop = o.y1 - bottom;
      f.splash.position.y = bottom + 0.02;
      const shape = `${deep.toFixed(2)} ${bottom.toFixed(2)}`;
      if (shape !== f.shape) shapeCurtain(f.curtain.geometry, o, deep, bottom);
      f.shape = shape;
    }
  }
}

function curtainGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const count = 4 * ROWS * COLUMNS;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const uvs = new Float32Array(count * 2);
  const index: number[] = [];
  for (let side = 0; side < 4; side++) for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) {
    const i = (side * ROWS + r) * COLUMNS + c;
    uvs.set([side * 1.37 + c / (COLUMNS - 1), r / (ROWS - 1)], i * 2);
    if (r < ROWS - 1 && c < COLUMNS - 1) index.push(i, i + 1, i + COLUMNS, i + 1, i + COLUMNS + 1, i + COLUMNS);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(index);
  return g;
}

/** Each side slides over the rim, then falls, drawing in as it goes. */
function shapeCurtain(g: THREE.BufferGeometry, o: Opening, deep: number, bottom: number): void {
  const position = g.getAttribute('position') as THREE.BufferAttribute;
  const [cx, cz, half] = [(o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2, (o.x1 - o.x0) / 2];
  const speed = 0.12 + Math.sqrt(deep) * 0.75;
  const long = Math.sqrt((o.y1 + deep * 0.6 - bottom) / 4.9);
  for (let side = 0; side < 4; side++) for (let r = 0; r < ROWS; r++) {
    const t = (r - 1) / (ROWS - 2);
    // The first row lies on the deck behind the rim.
    const out = r === 0 ? half + 0.16 : Math.max(0.05, half - 0.02 - speed * t * long * (1 - 0.35 * t));
    const y = r === 0 ? o.y1 + deep * 0.97 : o.y1 + deep * 0.6 - 4.9 * (t * long) ** 2;
    for (let c = 0; c < COLUMNS; c++) {
      const along = (c / (COLUMNS - 1)) * 2 - 1;
      const [a, b] = [out, along * Math.min(half, out + 0.03)];
      const [x, z] = [[a, b], [-b, a], [-a, -b], [b, -a]][side] as [number, number];
      position.setXYZ((side * ROWS + r) * COLUMNS + c, cx + x, y, cz + z);
    }
  }
  position.needsUpdate = true;
}

/** Torn sheets of falling water: mostly gaps when there is little of it. */
function curtainMaterial(): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const { x, y } = uv();
  const noise = noiseTexture();
  // Falling water stretches as it speeds up, and wanders a little from side to side.
  const fallen = sqrt(y.mul(drop).add(0.02));
  const wander = texture(noise, vec2(x.mul(0.3), fallen.mul(0.22).sub(time.mul(0.2)))).r.sub(0.5).mul(0.24);
  const wide = texture(noise, vec2(x.add(wander).mul(0.24), fallen.mul(0.2).sub(time.mul(0.33)))).b;
  const fine = texture(noise, vec2(x.add(wander).mul(0.8).add(0.4), fallen.mul(0.5).sub(time.mul(0.6)))).g;
  const strands = wide.mul(0.6).add(fine.mul(0.4)).toVar();
  const thin = amount.oneMinus().mul(0.3).add(0.3);
  // Smooth as glass over the rim; torn to froth by the time it lands.
  const body = smoothstep(thin.sub(y.oneMinus().mul(0.14)), thin.add(0.22), strands);
  const froth = smoothstep(0.52, 0.8, fine.add(y.mul(0.2)).add(wide.mul(0.12))).mul(smoothstep(0.02, 0.6, y));
  material.colorNode = mix(mix(color('#0a2c30'), color('#1a4c4b'), strands), color('#5b7c74'), froth.mul(0.8));
  material.opacityNode = body.mul(mix(float(0.4), float(0.72), y)).mul(smoothstep(0, 0.16, y));
  return material;
}

function dropGeometry(): THREE.BufferGeometry {
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  g.instanceCount = DROPS;
  const seeds = new Float32Array(DROPS * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.abs(Math.sin(i * 63.719 + 2.9) * 43758.5453) % 1;
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  return g;
}

/** Drops leaping out of the pool where it lands, and a low mist of the finest. */
function splashMaterial(): THREE.Material {
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const seed = attribute<'vec4'>('seed', 'vec4');
  const mist = smoothstep(0.84, 0.85, seed.w);
  const angle = seed.y.mul(6.283);
  const age = fract(time.mul(mix(float(1.9), float(0.6), mist)).add(seed.x.mul(9))).toVar();
  const t = age.mul(mix(float(0.45), float(1), mist));
  const leap = seed.z.mul(1.5).add(0.6).mul(sqrt(max(drop, 0.05)).mul(0.65));
  const away = t.mul(seed.x.mul(0.9).add(0.25)).add(seed.z.mul(0.3)).mul(mix(float(1), float(0.6), mist));
  const height = mix(leap.mul(t).sub(t.mul(t).mul(4.9)).max(0), t.mul(0.22), mist);
  const centre = modelViewMatrix.mul(vec4(cos(angle).mul(away), height, sin(angle).mul(away), 1)).xyz;
  const shown = smoothstep(0, 0.05, amount.mul(1.1).sub(seed.w.mul(0.85)));
  const size = mix(seed.z.mul(0.022).add(0.009), age.mul(0.35).add(0.16), mist).mul(shown);
  material.vertexNode = cameraProjectionMatrix.mul(vec4(centre.add(vec3(positionGeometry.xy.mul(size), 0)), 1));
  const round = smoothstep(0.5, 0.05, positionGeometry.xy.length());
  material.colorNode = mix(color('#2c6664'), color('#86b0a8'), seed.z.toVarying());
  material.opacityNode = round.mul(mix(float(0.6), age.oneMinus().mul(0.07), mist).toVarying());
  return material;
}
