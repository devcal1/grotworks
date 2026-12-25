import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, exp, length, mix, normalView, positionLocal, positionViewDirection, positionWorld, sin, smoothstep, vec3 } from 'three/tsl';
import { BELL } from '../../sim/seafloor.ts';
import { SPARS, WRECK } from '../../sim/wreck.ts';
import type { Assets } from './assets.ts';
import { openSea, seaTime, through } from './sea.ts';
import { DRY } from './treasure.ts';

/** The wreck, in the world's coordinates, as art/hulk.py planked it over the same shape goblins bump into; and its bell, which still rings. */
export class Hulk {
  readonly group = new THREE.Group();
  private readonly bell: THREE.Mesh;

  constructor({ hulk }: Assets, painted: THREE.Material) {
    const about = new THREE.Vector3(WRECK.x, 0, WRECK.z);
    const put = (name: string, material: THREE.Material, at = about) => {
      const mesh = new THREE.Mesh(hulk.get(name)!, material);
      mesh.position.copy(at);
      mesh.userData.wet = DRY;
      this.group.add(mesh);
      return mesh;
    };
    put('hulk', painted);
    this.bell = put('bell', painted, new THREE.Vector3(BELL.x, BELL.y + 0.55, BELL.z));

    const ink = attribute<'vec4'>('_tint', 'vec4');
    const off = positionWorld.sub(cameraPosition);
    const far = length(off);
    const glass = new THREE.MeshBasicNodeMaterial({ fog: false });
    glass.colorNode = mix(openSea(off.div(far)), ink.xyz.mul(ink.xyz).mul(2.6), through(far, 0.6));
    put('lamp', glass);
    // What has settled along her edges brightens and dims in waves that run the length of her, so that she shows from far off as a drawing of a ship.
    const life = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const wave = sin(ink.w.mul(Math.PI * 2).sub(seaTime.mul(0.9))).mul(0.42).add(0.58).toVarying();
    life.colorNode = ink.xyz.mul(ink.xyz).mul(wave).mul(normalView.dot(positionViewDirection).max(0).pow(1.5)).mul(2.4).mul(exp(far.mul(-0.045))).mul(smoothstep(1, 5, far));
    put('life', life).renderOrder = 6;

    // Someone's lantern hangs by the bell, and has not gone out.
    const light = new THREE.PointLight('#6fffc4', 30, 30, 1.3);
    light.position.set(BELL.x + 0.95, BELL.y + 0.25, BELL.z);
    // And a fainter one at the masthead shows the shape of her from above.
    const mast = new THREE.PointLight('#58c8ff', 60, 34, 1.15);
    const top = SPARS[1]![1];
    mast.position.set(top.x, top.y + 0.9, top.z);
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const r = length(positionLocal.xy).mul(2);
    m.colorNode = vec3(0.3, 1, 0.68).mul(exp(r.mul(-5)).sub(exp(-5)).max(0).add(exp(r.mul(-40)).mul(4))).mul(exp(far.mul(-0.022))).mul(smoothstep(0.6, 3, far));
    const glow = (at: THREE.Vector3, size: number) => {
      const s = new THREE.Sprite(m as unknown as THREE.SpriteMaterial);
      s.scale.setScalar(size);
      s.position.copy(at);
      s.renderOrder = 7;
      return s;
    };
    this.group.add(light, mast, glow(light.position, 6), glow(mast.position, 3.5));
  }

  /** It tolls every few seconds, which is what the sub has been steering by. */
  update(time: number): void {
    this.bell.rotation.x = Math.sin((time / 2.85) * Math.PI * 2) * 0.42;
  }
}
