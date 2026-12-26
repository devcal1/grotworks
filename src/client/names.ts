import * as THREE from 'three/webgpu';
import { toWorld } from '../sim/diving.ts';
import { HULL, radiusAt } from '../sim/hull.ts';
import { CLASSIC, type Guise, worn } from '../sim/guise.ts';
import { openWater } from '../sim/hunter.ts';
import type { Box, Level } from '../sim/level.ts';
import { vesselOf } from '../sim/levels.ts';
import { clearance, hullGap as shipGap } from '../sim/shallows.ts';
import { shutBox } from '../sim/water.ts';
import type { Player, Sub } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';

type Known = Pick<Player, 'look' | 'name'> & { guise?: Guise };
const skinOf = (p: Known) => worn(p.guise ?? CLASSIC[p.look % CLASSIC.length]!).skin;
/** What to call a goblin: its player's name, or failing that its colour. */
export const called = (p: Known) => p.name || skinOf(p).called;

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

/** Metres at which a name starts to fade, is as faint as it gets, and is gone. The dock is further from the sub than the last. */
const [FADES, FAINT, GONE] = [6, 50, 150];
/** How large and how plain a name is this far off, and whether its goblin is in plain view or behind something. */
export function showing(far: number, seen: boolean): { size: number; plain: number } {
  if (far >= GONE) return { size: 0, plain: 0 };
  const faded = Math.min(1, Math.max(0, Math.log(far / FADES) / Math.log(FAINT / FADES)));
  // The last stretch goes to nothing, so that no name blinks out.
  const last = Math.min(1, (GONE - far) / 30);
  return { size: Math.max(0.8, Math.min(1.5, 2.4 * far ** -0.42)), plain: (1 - 0.45 * faded) * (seen ? 1 : 0.8) * last };
}

/** Can one place be seen from another? A name shows either way, but fainter through a wall. */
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

/** Each player's name over its goblin's head, through walls and through the hull. */
export class NameTags {
  private readonly box = document.getElementById('names')!;
  private readonly tags = new Map<number, HTMLSpanElement>();
  private readonly at = new THREE.Vector3();
  /** How plainly each shows now, which follows what it should be, so that a doorway does not make it flicker. */
  private readonly plain = new Map<number, number>();

  /** `others` are in their vessel's coordinates. `abroad` is whether the camera is out in the sea. `drawnAt` moves a place outside to where it is drawn, as a leaning sub sees it. */
  update(others: Player[], sub: Sub | null, camera: THREE.PerspectiveCamera, abroad: boolean, dt: number, drawnAt = (at: THREE.Vector3) => at): void {
    const here = new Set(others.map((p) => p.id));
    for (const [id, tag] of this.tags) if (!here.has(id)) {
      tag.remove();
      this.tags.delete(id);
      this.plain.delete(id);
    }
    for (const p of others) {
      let tag = this.tags.get(p.id);
      if (!tag) {
        this.tags.set(p.id, tag = document.createElement('span'));
        this.box.append(tag);
      }
      const words = called(p);
      if (tag.textContent !== words) tag.textContent = words;
      tag.style.color = skinOf(p).ink;
      const shown = sub && !sub.loss && !sub.trip.result ? this.place(tag, p, sub, camera, abroad, drawnAt) : 0;
      tag.hidden = shown <= 0;
      if (shown <= 0) {
        this.plain.delete(p.id);
        continue;
      }
      const was = this.plain.get(p.id) ?? shown;
      const plain = was + (shown - was) * (1 - Math.exp(-dt * 8));
      this.plain.set(p.id, plain);
      tag.style.opacity = plain.toFixed(2);
    }
  }

  /** Put it in its place on the page. Says how plainly it shows, 0 to 1. */
  private place(tag: HTMLElement, p: Player, sub: Sub, camera: THREE.PerspectiveCamera, abroad: boolean, drawnAt: (at: THREE.Vector3) => THREE.Vector3): number {
    const flat = p.down > 0 || !!p.dead;
    const tall = flat ? 0.35 : p.crouched ? TUNING.goblin.crouchHeight : TUNING.goblin.height;
    const head = { x: p.x, y: p.y + tall * 0.85, z: p.z };
    const far = camera.position.distanceTo(head as THREE.Vector3);
    if (far >= GONE) return 0;
    this.at.set(p.x, p.y + tall + 0.28, p.z);
    if (p.out) drawnAt(this.at);
    this.at.project(camera);
    if (this.at.z > 1 || Math.abs(this.at.x) > 1.1 || Math.abs(this.at.y) > 1.1) return 0;
    const { size, plain } = showing(far, p.out === abroad && inSight(vesselOf(sub), sub, camera.position, head, abroad));
    const [x, y] = [(this.at.x * 0.5 + 0.5) * innerWidth, (0.5 - this.at.y * 0.5) * innerHeight];
    tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${size.toFixed(2)})`;
    return plain;
  }
}
