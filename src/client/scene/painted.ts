import * as THREE from 'three/webgpu';
import { attribute, bumpMap, float, lights, mix, normalWorld, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { Assets } from './assets.ts';

/** Height below which timber is dark and shiny with bilge water. Shared by every painted thing. */
export const wetLine = uniform(-10);
/** Brightness of the baked light, so it can breathe with the lanterns. */
export const bakedLevel = uniform(1);

/**
 * The game's one material for built things. Colour, wear and metal come from the model; the
 * brushwork comes from two stroke textures laid over it in real-world size.
 *
 * With `baked`, the surface takes its ambient and fixed light from the light map, and only
 * `live` lights are added on top. Without, it is lit by every light in the scene.
 */
export function paintedMaterial(assets: Assets, baked?: { live: THREE.Light[] }): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial();
  const tintWear = attribute<'vec4'>('_tint', 'vec4');
  const kind = attribute<'vec4'>('_mat', 'vec4');
  const tint = tintWear.xyz.mul(tintWear.xyz);
  const wear = tintWear.w;
  const metal = kind.x;
  const round = kind.z;
  const luck = kind.w;

  // Broad planes of colour, as if blocked in with a wide brush: a blurred read of the strokes,
  // sharpened into soft-edged steps. Finer strokes only break them up close to.
  const at = uv();
  const shift = vec2(luck.mul(7.3), luck.mul(3.1));
  const broad = texture(assets.grain, at.mul(vec2(0.3, 0.8)).add(shift));
  const planes = texture(assets.grain, at.mul(vec2(0.3, 0.8)).add(shift)).bias(float(3.2)).r.sub(0.5).mul(3.2);
  const fine = texture(assets.grain, at.mul(vec2(0.9, 2.1)).add(luck.mul(5.7)));
  const dabs = texture(assets.dabs, at.mul(1.9).add(luck));
  const stepped = smoothstep(-0.32, -0.12, planes).add(smoothstep(0.08, 0.3, planes)).sub(1).mul(0.24);
  const wood = stepped.add(broad.r.sub(0.5).mul(0.34)).add(fine.r.sub(0.5).mul(0.16));
  const stroke = mix(wood, dabs.r.sub(0.5).mul(0.7), round);
  const crack = mix(broad.b, float(0), round);
  const scuff = mix(float(0), dabs.b, round);

  // Light strokes lean warm and dark ones lean purple, as a painter would mix them.
  const warmth = smoothstep(-0.28, 0.28, stroke);
  const mixed = tint.mul(mix(vec3(0.6, 0.53, 0.68), vec3(1.38, 1.3, 1.16), warmth));
  // Edges rubbed back to pale wood or bright metal, broken up by the strokes.
  const rubbed = smoothstep(0.42, 0.8, wear.add(stroke.mul(0.9))).add(scuff.mul(0.35)).clamp();
  const pale = mix(tint.mul(1.7).add(vec3(0.05, 0.036, 0.022)), tint.mul(2.2).add(vec3(0.05)), metal);
  const painted = mix(mixed, pale, rubbed.mul(0.75)).mul(crack.mul(0.8).oneMinus());

  const wet = smoothstep(0.1, -0.02, positionWorld.y.sub(wetLine).add(stroke.mul(0.12)));
  material.colorNode = painted.mul(mix(vec3(1), vec3(0.42, 0.5, 0.52), wet));
  material.roughnessNode = mix(kind.y.sub(stroke.mul(0.3)).sub(rubbed.mul(0.12)), float(0.22), wet.mul(0.8)).clamp(0.12, 1);
  // Nothing here reflects a sky, so full metal would go black.
  material.metalnessNode = metal.mul(0.55);
  material.normalNode = bumpMap(mix(broad.g.sub(broad.b.mul(0.6)), dabs.g, round), mix(float(0.7), float(0.5), round));

  if (baked) {
    const stored = texture(assets.light, uv(1)).rgb;
    const light = stored.mul(stored).mul(2);
    // Strokes facing up catch a little more of the soft light, which keeps shadows painterly.
    const lift = stroke.mul(0.5).add(normalWorld.y.mul(0.06)).add(1);
    material.lightMapNode = light.mul(lift).mul(bakedLevel).mul(Math.PI);
    material.lightsNode = lights(baked.live);
  }
  return material;
}
