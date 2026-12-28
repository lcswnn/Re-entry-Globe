import * as THREE from "three";
import { expect, test } from "vitest";
import { dragHome, dragOrbit, pinchZoom, sideOn, wheelZoom } from "./camera";
import { vec } from "./orbit";

/** Where a point shows: x to the right, y up, from a camera at pos looking at target. */
function seen(point: THREE.Vector3, pos: THREE.Vector3, target: THREE.Vector3, up: THREE.Vector3) {
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 30);
  camera.position.copy(pos);
  camera.up.copy(up);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return point.clone().project(camera);
}
const V = (lon: number, lat: number, r = 1) => new THREE.Vector3(...vec(lon, lat)).multiplyScalar(r);

test("whole Earth: the ground follows the finger", () => {
  const view = { lon: 10, lat: 20, dist: 3.9 };
  const ground = V(10, 20);
  const look = () => seen(ground, V(view.lon, view.lat, view.dist), new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  dragHome(view, 40, 0);
  expect(look().x).toBeGreaterThan(0.01);
  dragHome(view, -40, 40);
  expect(look().y).toBeLessThan(-0.01);
});

for (const az of [-0.5, 0, 0.6, 2.5]) {
  test(`close to an object, seen from ${az}: the ground in front follows the finger`, () => {
    const view = { az, el: 0.55, dist: 0.455 };
    const target = V(30, 40, 1.03), up = target.clone().normalize();
    const fwd = new THREE.Vector3(0, 1, 0).cross(up).normalize(); // flying east
    const from = sideOn(target, fwd, view);
    const ground = from.clone().lerp(target, 0.5).normalize(); // the surface between the camera and the object
    const look = () => seen(ground, sideOn(target, fwd, view), target, up);
    const start = look();
    dragOrbit(view, 40, 0);
    expect(look().x - start.x).toBeGreaterThan(0.01);
    dragOrbit(view, -80, 0);
    expect(look().x - start.x).toBeLessThan(-0.01);
    dragOrbit(view, 40, 30);
    expect(look().y - start.y).toBeLessThan(-0.01); // down
  });
}

test("the wheel crosses the whole range in a few turns, and back undoes it", () => {
  expect(wheelZoom(-100, false)).toBeCloseTo(0.78, 2);
  expect(wheelZoom(100, false) * wheelZoom(-100, false)).toBeCloseTo(1);
});
test("a trackpad pinch, with its small steps, counts for more", () => {
  expect(wheelZoom(-4, true)).toBeLessThan(wheelZoom(-4, false));
});
test("one violent step does not jump across the range", () => {
  expect(wheelZoom(5000, false)).toBeLessThan(1.5);
  expect(wheelZoom(-5000, true)).toBeGreaterThan(0.65);
});
test("fingers moving apart zoom in, and further than they moved", () => {
  expect(pinchZoom(100, 200)).toBeLessThan(0.5);
  expect(pinchZoom(200, 100)).toBeGreaterThan(2);
  expect(pinchZoom(100, 0)).toBeLessThan(Infinity);
});
