// The outline Earth, the objects around it, their paths and the camera.
import * as THREE from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { mesh } from "topojson-client";
import atlas from "world-atlas/countries-50m.json";
import { type Airspaces, levelsAlong } from "./airspaces";
import { type Body, type Dot, type Glow, type Scene } from "./body";
import { type HomeView, type View, dragHome, dragOrbit, sideOn } from "./camera";
import { type LonLat, vec } from "./orbit";
import { type Relief, points } from "./relief";
import { type World, onCut, smooth } from "./smooth";
import { Spin } from "./spin";

const world = smooth(atlas as unknown as World, 0.35); // softer than the real coast, by about 40 km

const LINE = new THREE.Color("#f1f5ff");
const AMBER = new THREE.Color("#ffbe3d");
const HOT = new THREE.Color("#ff8357");
const BLUE = new THREE.Color("#1337a5");
const DEEP = new THREE.Color("#0f2d92");
const LEVELS = [LINE, AMBER, HOT];
const BODY = 0.0125; // drawn size: heights are true to life, but at true size an object would be far too small to see
const CLOSE = 0.455; // camera distance that shows an object about 80 pixels wide on a laptop
const GLIDE = { far: 0.9, near: 0.45 }; // seconds a thrown Earth keeps going, whole and close up
const LIFT = 0.002; // keeps paths and plumb lines just clear of the ground

/** A four-pointed star, like the ones on 1950s signs and clocks. */
function starburst(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 96;
  const x = c.getContext("2d")!;
  x.translate(48, 48);
  x.fillStyle = "#fff";
  x.beginPath();
  x.moveTo(0, -47);
  for (const [px, py] of [[36, 0], [0, 47], [-36, 0], [0, -47]]) x.quadraticCurveTo(0, 0, px, py);
  x.arc(0, 0, 11, 0, 7);
  x.fill();
  return new THREE.CanvasTexture(c);
}

const V = (lon: number, lat: number, r = 1) => new THREE.Vector3(...vec(lon, lat)).multiplyScalar(r);

interface Parts { body: THREE.Group; dot: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>; drop: THREE.LineSegments }
export interface Marker { body: Body; group: THREE.Group; parts: Parts; ms: number }
export type Mode = "home" | "object" | "ground";

export class Globe {
  readonly markers = new Map<string, Marker>();
  mode: Mode = "home";
  pulse: { group: THREE.Group; waves: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>[]; point: THREE.Vector3 } | null = null;
  guess: THREE.Vector3 | null = null;

  private star = starburst();
  private hinted = new THREE.Group();
  private flight: THREE.Points | null = null; // the last lap through the air, above the bold one on the ground
  private lapSpots: THREE.Vector3[] = [];
  private lapAt: THREE.Vector3 | null = null;
  private still = false;
  private shift = { x: 0, y: 0 };
  private picked?: (id: string) => void;
  private focusId: string | null = null;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.01, 30);
  private selection = new THREE.Group();
  private limb!: THREE.Line;
  private home = { lon: 10, lat: 22, dist: 3.9 };
  private orbit = { az: 0, el: 0, dist: 1 };
  private curShift = { x: 0, y: 0 };
  private blend = 1;
  private touched = false;
  private spin = new Spin();
  private target: THREE.Vector3 | null = null;
  private from = { pos: new THREE.Vector3(), target: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) };
  private unbind = new AbortController();

  /** Throws if the browser cannot draw 3D. */
  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setClearColor(BLUE);
    this.scene.add(this.selection, this.hinted);
    this.bindInput();
  }

  dispose() {
    this.unbind.abort();
    this.clearSelection();
    this.hint(null);
    this.star.dispose();
    this.renderer.dispose();
  }

  setStill(still: boolean) {
    this.still = still;
    if (!still) return;
    this.spin.stop();
    this.blend = 1; // no camera flight either, even one already under way
  }
  /** Called with an object's id when it is clicked. */
  onPick(fn: (id: string) => void) { this.picked = fn; }
  /** Slides the picture, in pixels, to leave room for a card. */
  shiftTo(x: number, y: number) { this.shift = { x, y }; }

  // ---------- Earth ----------
  buildSphere() {
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(0.997, 128, 96), new THREE.MeshBasicMaterial({ color: DEEP })));
    // A thin limb line, always facing the camera, sized to the visible horizon each frame.
    const pts = Array.from({ length: 361 }, (_, i) => new THREE.Vector3(Math.cos((i * Math.PI) / 180), Math.sin((i * Math.PI) / 180), 0));
    this.limb = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: LINE }));
    this.scene.add(this.limb);
  }
  buildGrid() {
    const p: number[] = [];
    const seg = (a: LonLat, b: LonLat) => p.push(...V(...a, 0.999), ...V(...b, 0.999));
    for (let lon = -180; lon < 180; lon += 15) for (let lat = -75; lat < 75; lat += 3) seg([lon, lat], [lon, lat + 3]);
    for (let lat = -75; lat <= 75; lat += 15) for (let lon = -180; lon < 180; lon += 3) seg([lon, lat], [lon + 3, lat]);
    this.scene.add(this.lines(p, 0.13));
  }
  buildOutlines(kind: "coast" | "border") {
    const p: number[] = [];
    for (const line of mesh(world, world.objects.countries, (a, b) => (kind === "coast") === (a === b)).coordinates)
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]];
        if (Math.abs(b[0] - a[0]) > 180) continue;
        if (onCut(a) && onCut(b)) continue; // not a real coast
        p.push(...V(a[0], a[1]), ...V(b[0], b[1]));
      }
    this.scene.add(this.lines(p, kind === "coast" ? 1 : 0.42));
  }

  /** Faint contours, like a topographic map: heights on land and depths at sea. */
  buildRelief(relief: Relief) {
    for (const [lines, opacity] of [[relief.land, 0.2], [relief.sea, 0.16]] as const) {
      const p = lines.flatMap((line) => points(line).flatMap((b, i, all) => (i ? [...V(...all[i - 1], 0.9995), ...V(...b, 0.9995)] : [])));
      this.scene.add(this.lines(p, opacity));
    }
  }

  private lines(p: number[], opacity: number) {
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: LINE, transparent: true, opacity }));
  }
  private dots(p: number[], color: THREE.Color, size: number) {
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color, size, sizeAttenuation: false, transparent: true }));
  }

  // ---------- objects ----------
  private model(shape: Body["shape"]) {
    const group = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, x = 0) => {
      const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: BLUE, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 12), new THREE.LineBasicMaterial({ color: LINE }));
      for (const m of [fill, edge]) { m.position.x = x; group.add(m); }
    };
    if (shape === "stage") {
      const tank = (len: number, r1: number, r2: number) => new THREE.CylinderGeometry(r1, r2, len, 14).rotateZ(Math.PI / 2);
      add(tank(1.5, 0.26, 0.26));
      add(tank(0.16, 0.2, 0.26), -0.83);
      add(tank(0.36, 0.09, 0.21), 0.96);
      group.rotation.y = Math.PI; // nose first, engine trailing
    } else if (shape === "iss") {
      add(new THREE.BoxGeometry(2, 0.09, 0.09));
      add(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 10).rotateX(Math.PI / 2));
      for (const x of [-0.95, -0.68, 0.68, 0.95]) add(new THREE.BoxGeometry(0.2, 0.015, 1.3), x);
    } else {
      add(new THREE.BoxGeometry(0.42, 0.42, 0.6));
      for (const s of [-1, 1]) for (const k of [0, 1, 2]) add(new THREE.BoxGeometry(0.27, 0.015, 0.44), s * (0.4 + k * 0.29));
    }
    group.scale.setScalar(BODY);
    return group;
  }

  /** Adds an object, or gives a known one its new course. */
  put(body: Body, ms: number) {
    const known = this.markers.get(body.id);
    if (known) known.body = body;
    else {
      const group = new THREE.Group();
      const parts: Parts = {
        body: this.model(body.shape),
        dot: new THREE.Points(
          new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3)),
          new THREE.PointsMaterial({ map: this.star, size: 26, sizeAttenuation: false, transparent: true, depthWrite: false }),
        ),
        // A plumb line to the ground, so it is clear what the object is above.
        drop: this.lines([0, 0, 0, 0, -1, 0, -0.004, -1, 0, 0.004, -1, 0, 0, -1, -0.004, 0, -1, 0.004], 0.8),
      };
      group.add(parts.body, parts.dot, parts.drop);
      this.scene.add(group);
      this.markers.set(body.id, { body, group, parts, ms });
    }
    this.markers.get(body.id)!.parts.dot.material.color.copy(LEVELS[body.level ?? 0]);
    this.place(body.id, ms);
  }
  remove(id: string) {
    const m = this.markers.get(id);
    if (!m) return;
    this.dispose3d(m.group);
    this.scene.remove(m.group);
    this.markers.delete(id);
    if (this.focusId === id) this.focusId = null;
  }
  show(id: string, visible: boolean) {
    const m = this.markers.get(id);
    if (m) m.group.visible = visible;
  }

  private heading(body: Body, ms: number): THREE.Vector3 {
    // An object that has landed keeps the direction it came down in.
    const from = body.landsAt === null ? ms : Math.min(ms, body.landsAt - 30_000);
    const a = V(...body.at(from));
    const ahead = V(...body.at(from + 30_000)).sub(a);
    return ahead.lengthSq() > 1e-12 ? ahead.normalize() : new THREE.Vector3(0, 1, 0).cross(a).normalize();
  }
  place(id: string, ms: number) {
    const m = this.markers.get(id);
    if (!m) return;
    const { body, group, parts } = m;
    const height = body.height(ms);
    const up = V(...body.at(ms));
    group.position.copy(up).multiplyScalar(1 + height);
    parts.drop.scale.y = Math.max(0.001, height - LIFT);
    const z = new THREE.Vector3().crossVectors(this.heading(body, ms), up).normalize();
    group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, z), up, z));
    m.ms = ms;
  }

  get focus(): Marker | null {
    return (this.focusId && this.markers.get(this.focusId)) || null;
  }
  focusOn(id: string | null) {
    this.focusId = id;
  }

  // ---------- selection: path, possible track, pulse, airspaces ----------
  private dispose3d(o: THREE.Object3D) {
    o.traverse((x) => {
      const m = x as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      m.geometry?.dispose();
      m.material?.dispose();
    });
  }
  clearSelection() {
    this.dispose3d(this.selection);
    this.selection.clear();
    this.pulse = this.guess = this.flight = this.lapAt = null;
    this.lapSpots = [];
  }
  select(scene: Scene, airspaces: Airspaces | null) {
    this.clearSelection();
    const flight = this.dotted(scene.dots);
    if (scene.likeliest.length) this.flight = flight;
    if (scene.ribbon.length > 1) this.track(scene, airspaces);
    if (scene.pulse) this.addPulse(...scene.pulse);
    if (scene.guess) this.addGuess(...scene.guess);
  }
  dotted(dots: Dot[], into = this.selection) {
    const p = dots.flatMap(({ lon, lat, height }) => [...V(lon, lat, 1 + Math.max(LIFT, height))]);
    const points = this.dots(p, LINE, 2.5);
    into.add(points);
    return points;
  }
  /** Shows a path in passing, such as while the mouse is over its object in the list. */
  hint(dots: Dot[] | null) {
    this.dispose3d(this.hinted);
    this.hinted.clear();
    if (dots) this.dotted(dots, this.hinted);
  }
  // Everywhere it could come down, as thin lines like the maps that agencies publish, with one lap drawn bold:
  // the one around the likeliest moment, coloured where it runs over an airspace at a level.
  private track({ ribbon, likeliest, lit, laps }: Scene, airspaces: Airspaces | null) {
    const at = ({ lon, lat }: Glow, r: number) => V(lon, lat, r);
    const g = new THREE.BufferGeometry().setFromPoints(ribbon.map((p) => at(p, 1.0015)));
    g.setAttribute("color", new THREE.Float32BufferAttribute(ribbon.flatMap(({ weight }) => [1, 1, 1, 0.1 + 0.35 * weight]), 4));
    this.selection.add(new THREE.Line(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })));
    if (likeliest.length < 2) return;
    const levels = airspaces ? levelsAlong(likeliest, lit, airspaces) : [];
    const bold = new LineGeometry();
    bold.setPositions(likeliest.flatMap((p) => [...at(p, 1.002)]));
    bold.setColors(likeliest.flatMap((_, i) => [...LEVELS[levels[i] ?? 0]]));
    this.selection.add(new Line2(bold, new LineMaterial({ vertexColors: true, linewidth: 3 })));
    if (laps > 1) this.lapSpots = likeliest.filter((_, i) => i % 12 === 0).map((p) => at(p, 1.002)); // every 3 minutes
  }
  /** A place on the likeliest lap to write beside: in view, inside the clear part of the screen and off the line to the card. It stays put while it can. Null while the pulse is in view, as its label says the same. */
  lapSpot(clear: { left: number; right: number; top: number; bottom: number }): THREE.Vector3 | null {
    const pulse = this.pulse && this.project(this.pulse.point);
    if (pulse?.visible && pulse.x > clear.left && pulse.x < clear.right && pulse.y > clear.top && pulse.y < clear.bottom) return null;
    const object = this.focus && this.project(this.focus.group.position);
    const middle = [(clear.left + clear.right) / 2, (clear.top + clear.bottom) / 2];
    const off = (p: THREE.Vector3) => {
      const s = this.project(p);
      if (!s.visible || s.x < clear.left || s.x > clear.right || s.y < clear.top || s.y > clear.bottom) return Infinity;
      if (object && s.y > object.y - 80 && s.y < object.y + 40) return Infinity;
      return Math.hypot(s.x - middle[0], s.y - middle[1]);
    };
    if (this.lapAt && off(this.lapAt) < Infinity) return this.lapAt;
    const best = this.lapSpots.map((p) => [off(p), p] as const).sort((a, b) => a[0] - b[0])[0];
    return (this.lapAt = best && best[0] < Infinity ? best[1] : null);
  }
  addPulse(lon: number, lat: number) {
    const g = new THREE.Group();
    const c = V(lon, lat, 1.004);
    g.position.copy(c);
    g.lookAt(c.clone().multiplyScalar(2));
    const ring = Array.from({ length: 97 }, (_, i) => new THREE.Vector3(Math.cos((i / 48) * Math.PI), Math.sin((i / 48) * Math.PI), 0));
    const make = () => new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring), new THREE.LineBasicMaterial({ color: LINE, transparent: true }));
    const fixed = make();
    fixed.scale.setScalar(0.03);
    const cross = this.lines([-0.13, 0, 0, -0.045, 0, 0, 0.13, 0, 0, 0.045, 0, 0, 0, -0.13, 0, 0, -0.045, 0, 0, 0.13, 0, 0, 0.045, 0], 0.9);
    const waves = [0, 1, 2].map(make);
    g.add(fixed, cross, this.dots([0, 0, 0], LINE, 6), ...waves);
    this.selection.add(g);
    this.pulse = { group: g, waves, point: c };
  }

  /** A plain diamond, which stays quiet beside the pulse of a real fall. */
  private addGuess(lon: number, lat: number) {
    const c = V(lon, lat, 1.004), s = 0.045;
    const g = this.lines([0, s, 0, s, 0, 0, s, 0, 0, 0, -s, 0, 0, -s, 0, -s, 0, 0, -s, 0, 0, 0, s, 0], 0.95);
    g.add(this.dots([0, 0, 0], LINE, 5));
    g.position.copy(c);
    g.lookAt(c.clone().multiplyScalar(2));
    this.selection.add(g);
    this.guess = c;
  }

  // ---------- camera ----------
  go(mode: "home", view?: HomeView): void;
  go(mode: "object" | "ground", view?: View): void;
  go(mode: Mode, view: HomeView & View = {}) {
    this.spin.stop();
    if (mode === "home" && this.mode === "home" && view.lon === undefined) return; // already there: a flight would lag behind a drag
    this.mode = mode;
    this.from = { pos: this.camera.position.clone(), target: (this.target ?? new THREE.Vector3()).clone(), up: this.camera.up.clone() };
    this.blend = this.still || !this.target ? 1 : 0;
    if (mode === "home") Object.assign(this.home, view);
    else Object.assign(this.orbit, { az: 0.3, el: 0.55, dist: CLOSE }, view);
  }
  private wanted() {
    const f = this.focus;
    if (this.mode === "home" || !f) {
      const narrow = Math.max(1, 0.88 / this.camera.aspect);
      return { pos: V(this.home.lon, this.home.lat, this.home.dist * narrow), target: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) };
    }
    // Side-on: stand off to one side of the focus with the ground "below", so the horizon curves behind it.
    const ground = this.mode === "ground" ? this.pulse : null;
    const target = (ground ? ground.point : f.group.position).clone();
    const up = target.clone().normalize();
    const fwd = this.heading(f.body, ground && f.body.landsAt ? f.body.landsAt : f.ms);
    fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    const pos = sideOn(target, fwd, this.orbit);
    if (pos.length() < 1.015) pos.setLength(1.015);
    return { pos, target, up };
  }

  private drag(dx: number, dy: number) {
    if (this.mode === "home") dragHome(this.home, dx, dy);
    else dragOrbit(this.orbit, dx, dy);
  }
  private bindInput() {
    const pts = new Map<number, PointerEvent>();
    let moved = 0;
    const c = this.canvas;
    const { signal } = this.unbind;
    const zoom = (k: number) => {
      if (this.mode === "home") this.home.dist = Math.min(6, Math.max(2.1, this.home.dist * k));
      else this.orbit.dist = Math.min(2.6, Math.max(0.14, this.orbit.dist * k));
    };
    c.addEventListener("pointerdown", (e) => {
      pts.set(e.pointerId, e);
      c.setPointerCapture(e.pointerId);
      moved = 0;
      this.touched = true;
      // A second finger makes it a pinch, which never throws the Earth.
      if (pts.size === 1) this.spin.grab(e.clientX, e.clientY, e.timeStamp);
      else this.spin.stop();
    }, { signal });
    c.addEventListener("pointermove", (e) => {
      const last = pts.get(e.pointerId);
      if (!last) return;
      const dx = e.clientX - last.clientX, dy = e.clientY - last.clientY;
      const other = [...pts.values()].find((p) => p.pointerId !== e.pointerId);
      if (other) {
        const d = (p: PointerEvent) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
        zoom(d(last) / Math.max(1, d(e)));
      } else this.drag(dx, dy);
      this.spin.move(e.clientX, e.clientY, e.timeStamp);
      moved += Math.abs(dx) + Math.abs(dy);
      pts.set(e.pointerId, e);
    }, { signal });
    const end = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (e.type !== "pointerup" || this.still) this.spin.stop();
      else if (moved < 6) { this.spin.stop(); this.pick(e.clientX, e.clientY); }
      else this.spin.release(e.timeStamp);
    };
    c.addEventListener("pointerup", end, { signal });
    c.addEventListener("pointercancel", end, { signal });
    c.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false, signal });
  }
  private pick(x: number, y: number) {
    let best: { d: number; id: string } | null = null;
    for (const [id, { group }] of this.markers) {
      if (!group.visible) continue;
      const s = this.project(group.position);
      const d = Math.hypot(s.x - x, s.y - y);
      if (s.visible && d < 30 && (!best || d < best.d)) best = { d, id };
    }
    if (best) this.picked?.(best.id);
  }

  /** Side of a square, in pixels, that frames the focused object. */
  frameSize(): number {
    if (!this.focus) return 0;
    const d = this.camera.position.distanceTo(this.focus.group.position);
    return Math.max(34, ((2.7 * BODY) / d) * (innerHeight / 2 / Math.tan((this.camera.fov * Math.PI) / 360)));
  }
  /** Screen position of a point, and whether it is in view with no Earth in the way. */
  project(p: THREE.Vector3) {
    const s = p.clone().project(this.camera);
    const cam = this.camera.position;
    const ray = p.clone().sub(cam);
    const len = ray.length();
    ray.normalize();
    const b = cam.dot(ray);
    const disc = b * b - (cam.lengthSq() - 0.99);
    const blocked = disc > 0 && -b - Math.sqrt(disc) < len - 0.02 && -b > 0;
    return { x: ((s.x + 1) / 2) * innerWidth, y: ((1 - s.y) / 2) * innerHeight, visible: !blocked && s.z < 1 };
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
  }
  frame(now: number, dt: number) {
    if (this.mode === "home" && !this.still && !this.touched && !this.pulse && !this.guess) this.home.lon += dt * 1.6;
    if (this.spin.turning) this.drag(...this.spin.step(dt, this.mode === "home" ? GLIDE.far : GLIDE.near));
    const w = this.wanted();
    this.blend = Math.min(1, this.blend + dt / 2.1);
    const k = this.blend < 0.5 ? 4 * this.blend ** 3 : 1 - (-2 * this.blend + 2) ** 3 / 2;
    const cam = this.camera;
    if (k < 1) {
      // Travel around the Earth rather than through it.
      const a = this.from.pos.clone().normalize(), b = w.pos.clone().normalize();
      const turn = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(a, b), k);
      cam.position.copy(a.applyQuaternion(turn)).multiplyScalar(THREE.MathUtils.lerp(this.from.pos.length(), w.pos.length(), k));
      this.target = this.from.target.clone().lerp(w.target, k);
      cam.up.copy(this.from.up).lerp(w.up, k).normalize();
    } else {
      cam.position.copy(w.pos);
      this.target = w.target;
      cam.up.copy(w.up);
    }
    cam.lookAt(this.target);
    const ease = this.still ? 1 : Math.min(1, dt * 3);
    this.curShift.x += (this.shift.x - this.curShift.x) * ease;
    this.curShift.y += (this.shift.y - this.curShift.y) * ease;
    cam.setViewOffset(innerWidth, innerHeight, this.curShift.x, this.curShift.y, innerWidth, innerHeight);
    cam.updateMatrixWorld();

    // Visible horizon circle: centre 1/d along the view, radius sqrt(1 - 1/d²).
    const d = cam.position.length();
    this.limb.position.copy(cam.position).multiplyScalar(1 / (d * d));
    this.limb.scale.setScalar(Math.sqrt(1 - 1 / (d * d)));
    this.limb.lookAt(cam.position);

    for (const [id, { parts }] of this.markers) {
      const on = id === this.focusId && this.mode !== "home";
      parts.drop.visible = on;
      parts.body.visible = on;
      parts.dot.visible = !on;
    }
    // From far off the two would only thicken each other.
    if (this.flight) this.flight.visible = this.mode === "object" && cam.position.distanceTo(this.target) < 1;
    // The pulse looks the same size from anywhere near it, and shrinks with the Earth from further out.
    this.pulse?.group.scale.setScalar(Math.min(1, cam.position.distanceTo(this.pulse.point) / 1.3));
    this.pulse?.waves.forEach((r, i) => {
      const p = this.still ? (i + 1) / 3 : (now / 2600 + i / 3) % 1;
      r.scale.setScalar(0.03 + p * 0.13);
      r.material.opacity = this.still ? 0.75 - i * 0.2 : (1 - p) ** 1.2;
    });
    this.renderer.render(this.scene, cam);
  }
}
