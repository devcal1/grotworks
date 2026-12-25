/** Smoothly approach a value regardless of frame rate. */
export const ease = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);
