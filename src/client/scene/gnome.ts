import * as THREE from 'three/webgpu';
import { IRON, type Timber, WOOD } from './timber.ts';

/** A gnome, standing on y = 0 and facing -Z, a little over half a metre to the tip of the hat. Very clean. */
export function drawGnome(t: Timber, where = new THREE.Matrix4()): void {
  const at = (x: number, y: number, z: number, rx = 0) => new THREE.Matrix4().multiplyMatrices(where, new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z));
  const ball = (r: number, x = 1, y = 1, z = 1) => new THREE.SphereGeometry(r, 14, 10).scale(x, y, z);
  for (const s of [-1, 1]) {
    t.shape(ball(0.045, 0.9, 0.7, 1.5), at(s * 0.05, 0.03, -0.015), '#4a2f20', WOOD, 0.2);
    t.shape(new THREE.CylinderGeometry(0.028, 0.034, 0.17, 8), at(s * 0.125, 0.19, -0.03, 0.5), '#3f6f9c', WOOD, 0.15);
    t.shape(ball(0.032), at(s * 0.125, 0.115, -0.075), '#e8b896', WOOD, 0.1);
    t.shape(ball(0.012), at(s * 0.032, 0.35, -0.083), '#120c0a', WOOD, 0);
  }
  t.shape(new THREE.CylinderGeometry(0.075, 0.115, 0.22, 16), at(0, 0.16, 0), '#3f6f9c', WOOD, 0.15);
  t.shape(new THREE.TorusGeometry(0.105, 0.014, 6, 20).rotateX(Math.PI / 2), at(0, 0.135, 0), '#c9a23a', IRON, 0.4);
  t.shape(ball(0.088), at(0, 0.33, 0), '#e8b896', WOOD, 0.1);
  t.shape(ball(0.026), at(0, 0.325, -0.095), '#dd8f78', WOOD, 0.1);
  // A beard that has been combed, and a hat that has been ironed.
  t.shape(new THREE.ConeGeometry(0.085, 0.2, 14).rotateX(Math.PI), at(0, 0.24, -0.05, 0.12), '#f4f0e6', WOOD, 0.1);
  t.shape(new THREE.ConeGeometry(0.1, 0.25, 16), at(0, 0.485, 0.012, 0.1), '#c23a2c', WOOD, 0.15);
}
