import * as THREE from 'three/webgpu';
import { attribute, bumpMap, float, lights, cameraPosition, mix, normalGeometry, normalWorld, positionGeometry, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { Assets, Cabin } from './assets.ts';
import { hearthLight } from './hearth.ts';

/**
 * Height below which a thing is dark and shiny with water: the `y` of its `userData.wet`, which
 * everything in one room can share. In a leaning sub it rises by `sx` and `sz` for each metre along and across.
 */
interface Wet { y: number; sx?: number; sz?: number }
const wetPlane = uniform(new THREE.Vector3(-10, 0, 0)).onObjectUpdate(({ object }) => {
  const wet = object?.userData.wet as Wet | undefined;
  return soaked.set(wet?.y ?? -10, wet?.sx ?? 0, wet?.sz ?? 0);
});
const soaked = new THREE.Vector3();
const wetLine = wetPlane.x.add(positionWorld.x.mul(wetPlane.y)).add(positionWorld.z.mul(wetPlane.z));
/** Where the main lantern's flame is, so thin ears can glow when it is behind them. */
export const flameAt = uniform(new THREE.Vector3());
/** Brightness of the baked light, so it can breathe with the lanterns. */
export const bakedLevel = uniform(1);
/** And for rooms with more light in them than lanterns, how much of it there is: `userData.fed`. */
const fedLevel = uniform(1).onObjectUpdate(({ object }) => (object?.userData.fed as number | undefined) ?? 1);
/** Brightness of the fire under the boiler, flickering. */
export const fireLevel = uniform(1);

/**
 * The game's one material for built things. Colour, wear and metal come from the model; the
 * brushwork comes from two stroke textures laid over it in real-world size.
 *
 * With `baked`, the surface takes its ambient and fixed light from the light map, and only
 * `live` lights are added on top. With `only`, those are all the lights it sees, which keeps other
 * rooms' lanterns from shining through walls. `rain` is how wet the weather makes it, 0 to 1. With neither of the first two, every light in the scene falls on it.
 */
export function paintedMaterial(assets: Assets, { baked, only, rain }: { baked?: { live: THREE.Light[]; light: Cabin['light']; fire?: Cabin['fire']; /** Daylight, and its colour and strength. */ day?: { map: THREE.Texture; level: THREE.Node<'vec3'> } }; only?: THREE.Light[]; rain?: THREE.Node<'float'> } = {}): THREE.MeshStandardNodeMaterial {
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

  const sunk = smoothstep(0.1, -0.02, positionWorld.y.sub(wetLine).add(stroke.mul(0.12)));
  const wet = rain ? sunk.max(rain) : sunk;
  material.colorNode = painted.mul(mix(vec3(1), vec3(0.42, 0.5, 0.52), wet));
  material.roughnessNode = mix(kind.y.sub(stroke.mul(0.3)).sub(rubbed.mul(0.12)), float(0.22), wet.mul(0.8)).clamp(0.12, 1);
  // Nothing here reflects a sky, so full metal would go black.
  material.metalnessNode = metal.mul(0.55);
  material.normalNode = bumpMap(mix(broad.g.sub(broad.b.mul(0.6)), dabs.g, round), mix(float(0.7), float(0.5), round));

  if (only) material.lightsNode = lights(only);
  if (baked) {
    const stored = texture(baked.light, uv(1)).rgb;
    let light: THREE.Node<'vec3'> = stored.mul(stored).mul(2).mul(bakedLevel).mul(fedLevel);
    if (baked.fire) {
      const cast = texture(baked.fire, uv(1)).r;
      light = light.add(vec3(1, 0.42, 0.13).mul(cast.mul(cast).mul(2)).mul(fireLevel));
    }
    if (baked.day) {
      const cast = texture(baked.day.map, uv(1)).r;
      light = light.add(baked.day.level.mul(cast.mul(cast).mul(2)));
    }
    light = light.add(hearthLight());
    // Strokes facing up catch a little more of the soft light, which keeps shadows painterly.
    const lift = stroke.mul(0.5).add(normalWorld.y.mul(0.06)).add(1);
    material.lightMapNode = light.mul(lift).mul(Math.PI);
    material.lightsNode = lights(baked.live);
  }
  return material;
}

/**
 * The same paint for living things. Their models carry no grain direction, so short dabs are laid
 * on from three sides of the rest pose and move with the skin. Ears let lantern light through.
 */
export function fleshMaterial(assets: Assets): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial();
  const tintWear = attribute<'vec4'>('_tint', 'vec4');
  const kind = attribute<'vec4'>('_mat', 'vec4');
  const tint = tintWear.xyz.mul(tintWear.xyz);
  const metal = kind.x;
  const thin = kind.z;

  const sides = normalGeometry.abs().pow(vec3(4));
  const share = sides.div(sides.x.add(sides.y).add(sides.z));
  const laid = (scale: number) => {
    const p = positionGeometry.mul(scale);
    return texture(assets.dabs, p.zy).mul(share.x).add(texture(assets.dabs, p.xz).mul(share.y)).add(texture(assets.dabs, p.xy).mul(share.z));
  };
  const broad = laid(1.7);
  const fine = laid(5.3);
  const stroke = broad.r.sub(0.5).mul(0.75).add(fine.r.sub(0.5).mul(0.3));
  const warmth = smoothstep(-0.25, 0.25, stroke);
  const mixed = tint.mul(mix(vec3(0.72, 0.66, 0.8), vec3(1.26, 1.22, 1.1), warmth));
  const rubbed = smoothstep(0.45, 0.85, tintWear.w.add(stroke.mul(0.8))).clamp();
  const pale = mix(tint.mul(1.55).add(vec3(0.03, 0.024, 0.016)), tint.mul(2.1).add(vec3(0.05)), metal);
  const painted = mix(mixed, pale, rubbed.mul(0.7));

  const wet = smoothstep(0.06, -0.02, positionWorld.y.sub(wetLine).add(stroke.mul(0.1)));
  material.colorNode = painted.mul(mix(vec3(1), vec3(0.5, 0.58, 0.6), wet));
  material.roughnessNode = mix(kind.y.sub(stroke.mul(0.25)), float(0.25), wet.mul(0.8)).clamp(0.1, 1);
  material.metalnessNode = metal.mul(0.55);
  material.normalNode = bumpMap(broad.g.add(fine.g.mul(0.3)), float(0.35));

  // A cool edge of light, strongest from above, lifts them off dark timber.
  const toEye = cameraPosition.sub(positionWorld).normalize();
  const rim = normalWorld.dot(toEye).clamp().oneMinus().pow(3).mul(normalWorld.y.mul(0.5).add(0.6));
  const toFlame = flameAt.sub(positionWorld);
  const behind = normalWorld.dot(toFlame.normalize()).negate().clamp();
  const through = vec3(1, 0.3, 0.1).mul(behind.mul(thin).mul(3.2)).div(toFlame.dot(toFlame).add(0.6));
  material.emissiveNode = painted.add(0.02).mul(vec3(0.42, 0.36, 0.85)).mul(rim.mul(0.55)).add(through.mul(tint.add(0.12))).add(tint.mul(kind.w.mul(0.16)));
  return material;
}
