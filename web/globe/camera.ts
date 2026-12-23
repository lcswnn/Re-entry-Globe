// Where the camera stands, and how a drag moves it.
import * as THREE from "three";

export interface View { az?: number; el?: number; dist?: number } // around an object: angles in radians, distance in Earth radii
export interface HomeView { lon?: number; lat?: number; dist?: number } // the whole Earth: the place underneath, in degrees

/** The camera's place, to one side of a target moving along fwd, with the ground below. */
export function sideOn(target: THREE.Vector3, fwd: THREE.Vector3, { az, el, dist }: Required<View>): THREE.Vector3 {
  const up = target.clone().normalize();
  const side = new THREE.Vector3().crossVectors(fwd, up).normalize();
  const flat = side.multiplyScalar(Math.cos(az)).addScaledVector(fwd, -Math.sin(az));
  return target.clone().addScaledVector(flat, dist * Math.cos(el)).addScaledVector(up, dist * Math.sin(el));
}

// A drag of dx, dy pixels. The Earth follows the finger, so the camera goes the other way.
export function dragHome(view: Required<HomeView>, dx: number, dy: number) {
  view.lon -= dx * 0.25;
  view.lat = Math.min(80, Math.max(-80, view.lat + dy * 0.25));
}
export function dragOrbit(view: Required<View>, dx: number, dy: number) {
  view.az += dx * 0.006;
  view.el = Math.min(1.35, Math.max(0.12, view.el + dy * 0.005));
}
