import * as THREE from 'three/webgpu';
import { agxToneMapping, dot, float, mix, screenUV, smoothstep, vec3 } from 'three/tsl';

/** The final look: exposure, purple shadows, warm lights and darkened corners. */
export function grade(scene: THREE.Node<'vec3'>): THREE.Node<'vec3'> {
  const mapped = vec3(agxToneMapping(scene, float(2)) as THREE.Node<'vec3'>);
  const level = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  // AgX is gentle; put back some colour and bite.
  const rich = mix(vec3(level), mapped, 1.12).max(0);
  const contrast = mix(rich, rich.mul(rich).mul(rich.mul(-2).add(3)), 0.35);
  const shadow = smoothstep(0.22, 0, level);
  const toned = contrast.add(vec3(0.008, 0.002, 0.02).mul(shadow)).mul(mix(vec3(1), vec3(1.07, 1, 0.88), smoothstep(0.15, 0.7, level)));
  const corner = screenUV.sub(0.5).length();
  return toned.mul(smoothstep(0.95, 0.35, corner).mul(0.45).add(0.55));
}
