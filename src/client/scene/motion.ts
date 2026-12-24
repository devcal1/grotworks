import type { Craft } from '../../sim/craft.ts';

/** A value on a spring. */
export class Spring {
  at = 0;
  speed = 0;
  step(target: number, dt: number, stiff: number, damp: number): void {
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.01) {
      const h = Math.min(left, 0.01);
      this.speed += ((target - this.at) * stiff - this.speed * damp) * h;
      this.at += this.speed * h;
    }
  }
}

/**
 * How far the sub leans. Decks stay flat in the simulation, which only knows which way is downhill;
 * here the camera, and so the whole sub round it, tips over, and lanterns and water hang true.
 * Swaying in turns and climbs is for show, and comes on top of the lean from water inside.
 * `roll` is starboard down, `pitch` is bow up, both in radians.
 */
export class Motion {
  private readonly rolls = new Spring();
  private readonly pitches = new Spring();
  private readonly sloshX = new Spring();
  private readonly sloshZ = new Spring();
  private readonly swingX = new Spring();
  private readonly swingZ = new Spring();
  /** The lean that water inside the sub gives it, which the simulation knows about too. */
  private readonly list = new Spring();
  private readonly trim = new Spring();
  private jolt: number | null = null;
  private last = 0;
  private gather = 0;
  /** What is left of the last knock, in metres of shaking. */
  shake = 0;

  update(c: Craft, slope: { x: number; z: number }, time: number, dt: number): void {
    const ahead = c.vx * Math.cos(c.heading) + c.vz * Math.sin(c.heading);
    // Picking up speed lifts the bow; smoothed, because it comes from differences.
    if (dt > 0) this.gather += (Math.max(-1, Math.min(1, (ahead - this.last) / dt)) - this.gather) * Math.min(1, dt * 3);
    this.last = ahead;
    const swell = c.moored ? 0.4 : 1;
    this.list.step(Math.atan(slope.z), dt, 6, 3);
    this.trim.step(-Math.atan(slope.x), dt, 6, 3);
    const roll = c.turning * 0.6 + (Math.sin(time * 0.53) * 0.006 + Math.sin(time * 0.31 + 2) * 0.005) * swell;
    const pitch = c.vy * 0.05 + this.gather * 0.06 + Math.sin(time * 0.41 + 1) * 0.005 * swell;
    if (this.jolt !== null && c.jolt.id !== this.jolt) {
      const { x, z, hard } = c.jolt;
      this.rolls.speed -= Math.sign(z) * Math.min(hard, 2.5) * 0.12;
      this.pitches.speed -= Math.sign(x) * Math.min(hard, 2.5) * 0.08;
      this.shake = Math.min(0.09, hard * 0.045);
    }
    this.jolt = c.jolt.id;
    this.shake *= Math.exp(-3.5 * dt);
    this.rolls.step(roll, dt, 9, 3);
    this.pitches.step(pitch, dt, 9, 3);
    // Hanging things overshoot, and water more slowly still.
    this.swingX.step(this.rolls.at + this.list.at, dt, 14, 0.9);
    this.swingZ.step(this.pitches.at + this.trim.at, dt, 14, 0.9);
    this.sloshX.step(this.rolls.at, dt, 5, 0.5);
    this.sloshZ.step(this.pitches.at, dt, 3, 0.4);
  }

  /** How far to tip the view: all of the lean, and most of the sway. */
  get tilt(): { roll: number; pitch: number } { return { roll: this.list.at + this.rolls.at * 0.7, pitch: this.trim.at + this.pitches.at * 0.7 }; }
  get swing(): { x: number; z: number } { return { x: -this.swingX.at, z: -this.swingZ.at }; }
  /** What the water's surface does besides lying level. */
  get slosh(): { x: number; z: number } { return { x: -this.sloshX.at, z: -this.sloshZ.at }; }
}
