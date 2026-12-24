import * as THREE from 'three/webgpu';
import { toWorld } from '../sim/diving.ts';
import { HULL, radiusAt } from '../sim/hull.ts';
import { openWater } from '../sim/hunter.ts';
import type { Box, Level } from '../sim/level.ts';
import { vesselOf } from '../sim/levels.ts';
import { clearance, hullGap as shipGap } from '../sim/shallows.ts';
import { shutBox } from '../sim/water.ts';
import type { Player, Sub } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';

const COLOURS = [
  { called: 'The green one', ink: '#b9e08a' }, { called: 'The teal one', ink: '#8fe3cf' },
  { called: 'The yellow one', ink: '#f6d873' }, { called: 'The purple one', ink: '#d6b0f2' },
];
const colourOf = (look: number) => COLOURS[look % COLOURS.length]!;
/** What to call a goblin: its player's name, or failing that its colour. */
export const called = (p: Pick<Player, 'look' | 'name'>) => p.name || colourOf(p.look).called;

/** Metres at which a name starts to fade and is gone, aboard and in the sea. */
const FADES = { in: [9, 14], out: [14, 22] } as const;
type Place = { x: number; y: number; z: number };

/** Does the straight line between two places pass through this box? One that holds the eye does not count. */
export function crosses(b: Omit<Box, 'kind'>, from: Place, to: Place): boolean {
  let [enter, leave] = [0, 1];
  for (const [k, low, high] of [['x', b.x0, b.x1], ['y', b.y0, b.y1], ['z', b.z0, b.z1]] as const) {
    const way = to[k] - from[k];
    if (Math.abs(way) < 1e-9) {
      if (from[k] < low || from[k] > high) return false;
      continue;
    }
    const [p, q] = [(low - from[k]) / way, (high - from[k]) / way];
    enter = Math.max(enter, Math.min(p, q));
    leave = Math.min(leave, Math.max(p, q));
    if (enter > leave) return false;
  }
  return enter > 0;
}

/** Can one place be seen from another? Names must not give away who is behind a wall. */
export function inSight(level: Level, sub: Pick<Sub, 'open' | 'craft'>, eye: Place, head: Place, outside: boolean): boolean {
  if (!outside) return !level.boxes.some((b) => b.kind !== 'rope' && b.kind !== 'rail' && crosses(b, eye, head)) && !level.hatches.some((h, i) => !sub.open[i] && crosses(shutBox(h), eye, head));
  // In the sea there is the vessel itself, and rock.
  if (level.kind === 'ship') {
    const [from, to] = [toWorld(sub.craft, eye), toWorld(sub.craft, head)];
    return !Array.from({ length: 24 }, (_, i) => (i + 1) / 25).some((t) => {
      const at = (a: Place, b: Place) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
      const p = at(from, to);
      return shipGap(at(eye, head)).gap < 0 || clearance(p.x, p.y, p.z).gap < 0;
    });
  }
  for (let i = 1; i < 16; i++) {
    const t = i / 16;
    const [x, y, z] = [eye.x + (head.x - eye.x) * t, eye.y + (head.y - eye.y) * t, eye.z + (head.z - eye.z) * t];
    if (Math.hypot(y - HULL.axis, z) < radiusAt(x)) return false;
  }
  return openWater(toWorld(sub.craft, eye), toWorld(sub.craft, head));
}

/** Each player's name over its goblin's head. */
export class NameTags {
  private readonly box = document.getElementById('names')!;
  private readonly tags = new Map<number, HTMLSpanElement>();
  private readonly at = new THREE.Vector3();

  /** `others` are in their vessel's coordinates. `abroad` is whether the camera is out in the sea. */
  update(others: Player[], sub: Sub | null, camera: THREE.PerspectiveCamera, abroad: boolean): void {
    const here = new Set(others.map((p) => p.id));
    for (const [id, tag] of this.tags) if (!here.has(id)) {
      tag.remove();
      this.tags.delete(id);
    }
    for (const p of others) {
      let tag = this.tags.get(p.id);
      if (!tag) {
        this.tags.set(p.id, tag = document.createElement('span'));
        this.box.append(tag);
      }
      const words = called(p);
      if (tag.textContent !== words) tag.textContent = words;
      tag.style.color = colourOf(p.look).ink;
      const shown = sub && !sub.loss && !sub.trip.result ? this.place(tag, p, sub, camera, abroad) : 0;
      tag.hidden = shown <= 0;
      if (shown > 0) tag.style.opacity = shown.toFixed(2);
    }
  }

  /** Put it in its place on the page. Says how plainly it shows, 0 to 1. */
  private place(tag: HTMLElement, p: Player, sub: Sub, camera: THREE.PerspectiveCamera, abroad: boolean): number {
    if (p.out !== abroad) return 0;
    const flat = p.down > 0 || !!p.dead;
    const tall = flat ? 0.35 : p.crouched ? TUNING.goblin.crouchHeight : TUNING.goblin.height;
    const head = { x: p.x, y: p.y + tall * 0.85, z: p.z };
    const far = camera.position.distanceTo(head as THREE.Vector3);
    const [fade, gone] = FADES[abroad ? 'out' : 'in'];
    if (far > gone) return 0;
    this.at.set(p.x, p.y + tall + 0.28, p.z).project(camera);
    if (this.at.z > 1 || Math.abs(this.at.x) > 1.1 || Math.abs(this.at.y) > 1.1) return 0;
    if (!inSight(vesselOf(sub), sub, camera.position, head, abroad)) return 0;
    const [x, y] = [(this.at.x * 0.5 + 0.5) * innerWidth, (0.5 - this.at.y * 0.5) * innerHeight];
    const size = Math.max(0.95, Math.min(1.5, 4.2 / far));
    tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${size.toFixed(2)})`;
    return Math.min(1, (gone - far) / (gone - fade));
  }
}
