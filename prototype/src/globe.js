// The outline Earth, objects, paths and camera.
import * as THREE from "three";
import { feature, mesh } from "topojson-client";
import world from "world-atlas/countries-50m.json";
import { countryAt, track, vec } from "./model.js";

const LINE = new THREE.Color("#f1f5ff");
const AMBER = new THREE.Color("#ffbe3d");
const HOT = new THREE.Color("#ff8357");
const BLUE = new THREE.Color("#1337a5");
const DEEP = new THREE.Color("#0f2d92");
const ALT = 0.1; // drawn height, exaggerated so objects clear the surface
const BODY = 0.04; // drawn size: far bigger than true scale, small against the Earth

const V = (lon, lat, r = 1) => new THREE.Vector3(...vec(lon, lat)).multiplyScalar(r);

export class Globe {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.dpr = Math.min(devicePixelRatio, 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setClearColor(BLUE);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.01, 30);
    this.canvas = canvas;
    this.mode = "home";
    this.home = { lon: 10, lat: 22, dist: 3.9 };
    this.orbit = { az: 0, el: 0, dist: 1 };
    this.shift = { x: 0, y: 0 };
    this.curShift = { x: 0, y: 0 };
    this.markers = new Map();
    this.still = false;
    this.blend = 1;
    this.selection = new THREE.Group();
    this.scene.add(this.selection);
    this.bindInput();
  }

  // ---------- Earth ----------
  buildSphere() {
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(0.997, 128, 96), new THREE.MeshBasicMaterial({ color: DEEP })));
    // A thin limb line, always facing the camera, sized to the visible horizon each frame.
    const pts = Array.from({ length: 361 }, (_, i) => new THREE.Vector3(Math.cos((i * Math.PI) / 180), Math.sin((i * Math.PI) / 180), 0));
    this.limb = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: LINE }));
    this.scene.add(this.limb);
  }
  buildGrid() {
    const p = [];
    const seg = (a, b) => p.push(...V(...a, 0.999), ...V(...b, 0.999));
    for (let lon = -180; lon < 180; lon += 15) for (let lat = -75; lat < 75; lat += 3) seg([lon, lat], [lon, lat + 3]);
    for (let lat = -75; lat <= 75; lat += 15) for (let lon = -180; lon < 180; lon += 3) seg([lon, lat], [lon + 3, lat]);
    this.scene.add(this.lines(p, 0.13));
  }
  lines(p, opacity) {
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: LINE, transparent: true, opacity }));
  }
  buildOutlines(kind) {
    const filter = kind === "coast" ? (a, b) => a === b : (a, b) => a !== b;
    const p = [];
    for (const line of mesh(world, world.objects.countries, filter).coordinates)
      for (let i = 1; i < line.length; i++) {
        if (Math.abs(line[i][0] - line[i - 1][0]) > 180) continue;
        // The data cuts land along the date line; leave those seams undrawn.
        if (Math.abs(line[i][0]) > 179.99 && Math.abs(line[i - 1][0]) > 179.99) continue;
        if (line[i][1] < -89.9 && line[i - 1][1] < -89.9) continue;
        p.push(...V(...line[i - 1]), ...V(...line[i]));
      }
    this.scene.add(this.lines(p, kind === "coast" ? 1 : 0.42));
  }
  // An even lattice of points, each tagged with its country, used to light up airspaces.
  buildLattice() {
    const n = 90000;
    this.lattice = new Map();
    for (let i = 0; i < n; i++) {
      const lat = (Math.asin(1 - (2 * (i + 0.5)) / n) * 180) / Math.PI;
      const lon = (((i * 137.50776405) % 360) + 360) % 360 - 180;
      const c = countryAt(lon, lat);
      if (c < 0) continue;
      if (!this.lattice.has(c)) this.lattice.set(c, []);
      this.lattice.get(c).push([lon, lat]);
    }
  }

  // ---------- objects ----------
  dots(positions, color, size, opacity = 1) {
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color, size, sizeAttenuation: false, transparent: true, opacity }));
  }
  model(kind) {
    const group = new THREE.Group();
    const add = (geo, x = 0, y = 0, angle = 12) => {
      const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: BLUE, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo, angle), new THREE.LineBasicMaterial({ color: LINE }));
      for (const m of [fill, edge]) { m.position.set(x, y, 0); group.add(m); }
    };
    if (kind === "stage") {
      const tank = (len, r1, r2) => new THREE.CylinderGeometry(r1, r2, len, 14).rotateZ(Math.PI / 2);
      add(tank(1.5, 0.26, 0.26));
      add(tank(0.16, 0.2, 0.26), -0.83);
      add(tank(0.36, 0.09, 0.21), 0.96);
      group.rotation.y = Math.PI; // nose first, engine trailing
    } else if (kind === "iss") {
      add(new THREE.BoxGeometry(2, 0.09, 0.09));
      add(new THREE.CylinderGeometry(0.11, 0.11, 0.9, 10).rotateX(Math.PI / 2));
      for (const x of [-0.95, -0.68, 0.68, 0.95]) add(new THREE.BoxGeometry(0.2, 0.015, 1.3), x);
    } else {
      add(new THREE.BoxGeometry(0.42, 0.42, 0.6));
      for (const s of [-1, 1]) for (const k of [0, 1, 2]) add(new THREE.BoxGeometry(0.27, 0.015, 0.44), s * (0.4 + k * 0.29));
    }
    return group;
  }
  addObject(o) {
    const g = new THREE.Group();
    const body = this.model(o.type === "burn" ? "sat" : o.type);
    const dot = this.dots([0, 0, 0], LINE, 7);
    // A plumb line to the ground, so it is clear what the object is above.
    const drop = this.lines([0, 0, 0, 0, -1, 0, -0.012, -1, 0, 0.012, -1, 0, 0, -1, -0.012, 0, -1, 0.012], 0.8);
    g.add(body, dot, drop);
    g.userData = { body, dot, drop };
    this.scene.add(g);
    this.markers.set(o.id, { o, g });
  }

  heading(o, t) {
    const a = V(...track(o, t));
    return V(...track(o, t + 0.5)).sub(a).normalize();
  }
  place(o, t) {
    const { g } = this.markers.get(o.id);
    // An object in the demo comes down at its end time; live ones stay at orbit height.
    const drop = o.id === "demo" ? Math.max(0, 1 - Math.max(0, (t - o.at + 14) / 14)) : 1;
    const up = V(...track(o, t));
    g.position.copy(up).multiplyScalar(1 + ALT * drop);
    g.userData.drop.scale.y = Math.max(0.001, ALT * drop - 0.002);
    const x = this.heading(o, t);
    const z = new THREE.Vector3().crossVectors(x, up).normalize();
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, z), up, z));
    o.t = t;
  }

  // ---------- selection: path, glow, pulse, airspaces, planes ----------
  clearSelection() {
    this.selection.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); });
    this.selection.clear();
    this.pulse = null;
    this.selected = null;
  }
  dotted(o, from, to) {
    const p = [];
    const step = 0.22;
    for (let t = from; t <= to; t += step) {
      const k = Math.min(1, (o.at - t) / 14);
      p.push(...V(...track(o, t), 1.002 + (ALT - 0.002) * Math.sin((Math.max(0, k) * Math.PI) / 2)));
    }
    this.selection.add(this.dots(p, LINE, 2.5));
  }
  select(o) {
    this.clearSelection();
    this.selected = o;
    if (o.type === "iss") return;
    // The final lap as a dotted line, coming down at the most likely spot.
    this.dotted(o, Math.max(0, o.at - 88), o.at);

    // The whole possible path as a ribbon, brighter where a fall is more likely.
    const { samples, spaces } = o.calc;
    const pos = [], col = [], idx = [];
    const peak = Math.max(...samples.map((s) => s.w));
    const every = Math.max(1, Math.floor(samples.length / 3600));
    samples.filter((_, i) => i % every === 0).forEach((s, i, all) => {
      const c = V(s.lon, s.lat, 1.0015);
      const n = all[Math.min(i + 1, all.length - 1)];
      const m = all[Math.max(0, i - 1)];
      const side = V(n.lon, n.lat).sub(V(m.lon, m.lat)).cross(c).normalize();
      for (const k of [-1, 0, 1]) {
        pos.push(...c.clone().addScaledVector(side, k * 0.021));
        col.push(1, 1, 1, k ? 0 : 0.62 * (s.w / peak));
      }
      if (i) { const a = (i - 1) * 3, b = i * 3; idx.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, a + 2, b + 1, b + 2, a + 2); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    this.selection.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })));

    for (const s of spaces.filter((s) => s.level > 0)) {
      const pts = (this.lattice.get(s.c) ?? []).flatMap(([lon, lat]) => [...V(lon, lat, 1.001)]);
      this.selection.add(this.dots(pts, s.level === 2 ? HOT : AMBER, 2.5));
      this.addPlanes(s);
    }
    this.addPulse(...track(o, o.at));
  }
  addPlanes(s) {
    const spots = this.lattice.get(s.c) ?? [];
    if (!spots.length) return;
    const p = [];
    for (let i = 0; i < Math.min(s.planes, 45); i++) {
      const [lon, lat] = spots[(i * 7919) % spots.length];
      const c = V(lon + ((i * 0.37) % 0.8), lat + ((i * 0.53) % 0.8), 1.006);
      const a = i * 2.4;
      const east = new THREE.Vector3(0, 1, 0).cross(c).normalize();
      const north = c.clone().cross(east).normalize();
      const f = east.clone().multiplyScalar(Math.cos(a)).addScaledVector(north, Math.sin(a));
      const w = east.multiplyScalar(-Math.sin(a)).addScaledVector(north, Math.cos(a));
      const at = (u, v) => c.clone().addScaledVector(f, u * 0.0065).addScaledVector(w, v * 0.0065);
      p.push(...at(1, 0), ...at(-1, 0), ...at(-0.1, 0.9), ...at(0.3, 0), ...at(0.3, 0), ...at(-0.1, -0.9));
    }
    this.selection.add(this.lines(p, 0.95));
  }
  addPulse(lon, lat) {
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
    this.pulse = { waves, point: c };
  }

  // ---------- camera ----------
  go(mode, view = {}) {
    this.mode = mode;
    this.from = { pos: this.camera.position.clone(), target: (this.target ?? new THREE.Vector3()).clone(), up: this.camera.up.clone() };
    this.blend = this.still || !this.target ? 1 : 0;
    if (mode === "home") Object.assign(this.home, view);
    else Object.assign(this.orbit, { az: 0.3, el: 0.55, dist: 1.45 }, view);
  }
  wanted() {
    if (this.mode === "home") {
      const narrow = Math.max(1, 1.05 / this.camera.aspect);
      return { pos: V(this.home.lon, this.home.lat, this.home.dist * narrow), target: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) };
    }
    // Side-on: stand off to one side of the focus with the ground "below", so the horizon curves behind it.
    const o = this.focus;
    const ground = this.mode === "ground";
    const t = ground ? o.at : o.t;
    const up = V(...track(o, t));
    const target = ground ? up.clone() : this.markers.get(o.id).g.position.clone();
    const fwd = this.heading(o, t);
    const side = new THREE.Vector3().crossVectors(fwd, up).normalize();
    const { az, el, dist } = this.orbit;
    const flat = side.multiplyScalar(Math.cos(az)).addScaledVector(fwd, -Math.sin(az));
    const pos = target.clone().addScaledVector(flat, dist * Math.cos(el)).addScaledVector(up, dist * Math.sin(el));
    if (pos.length() < 1.06) pos.setLength(1.06);
    return { pos, target, up };
  }
  bindInput() {
    const pts = new Map();
    let moved = 0;
    const c = this.canvas;
    const zoom = (k) => {
      if (this.mode === "home") this.home.dist = Math.min(6, Math.max(2.1, this.home.dist * k));
      else this.orbit.dist = Math.min(2.6, Math.max(0.45, this.orbit.dist * k));
    };
    c.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, e); c.setPointerCapture(e.pointerId); moved = 0; this.touched = true; });
    c.addEventListener("pointermove", (e) => {
      const last = pts.get(e.pointerId);
      if (!last) return;
      const dx = e.clientX - last.clientX, dy = e.clientY - last.clientY;
      if (pts.size === 2) {
        const other = [...pts.values()].find((p) => p.pointerId !== e.pointerId);
        const d = (p) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
        zoom(d(last) / Math.max(1, d(e)));
      } else if (this.mode === "home") {
        this.home.lon -= dx * 0.25;
        this.home.lat = Math.min(80, Math.max(-80, this.home.lat + dy * 0.25));
      } else {
        this.orbit.az -= dx * 0.006;
        this.orbit.el = Math.min(1.35, Math.max(0.12, this.orbit.el + dy * 0.005));
      }
      moved += Math.abs(dx) + Math.abs(dy);
      pts.set(e.pointerId, e);
    });
    const end = (e) => {
      if (pts.delete(e.pointerId) && e.type === "pointerup" && moved < 6) this.pick(e.clientX, e.clientY);
    };
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
    c.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
  }
  pick(x, y) {
    let best = null;
    for (const { o, g } of this.markers.values()) {
      if (!g.visible || o.id === "demo") continue;
      const s = this.project(g.position);
      const d = Math.hypot(s.x - x, s.y - y);
      if (s.visible && d < 30 && (!best || d < best.d)) best = { d, o };
    }
    if (best) this.onpick?.(best.o);
  }
  // Side of a square, in pixels, that frames the focused object.
  frameSize() {
    const d = this.camera.position.distanceTo(this.markers.get(this.focus.id).g.position);
    return Math.max(34, ((2.7 * BODY) / d) * (innerHeight / 2 / Math.tan((this.camera.fov * Math.PI) / 360)));
  }
  // Screen position of a point, and whether the Earth is in the way.
  project(p) {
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
  frame(now, dt) {
    if (this.mode === "home" && !this.still && !this.touched) this.home.lon += dt * 1.6;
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

    for (const { o, g } of this.markers.values()) {
      const on = o === this.focus && this.mode !== "home";
      const { body, dot, drop } = g.userData;
      drop.visible = on;
      body.visible = on;
      dot.visible = !on;
      body.scale.setScalar(BODY);
    }
    if (this.pulse) {
      this.pulse.waves.forEach((r, i) => {
        const p = this.still ? (i + 1) / 3 : (now / 2600 + i / 3) % 1;
        r.scale.setScalar(0.03 + p * 0.13);
        r.material.opacity = this.still ? 0.75 - i * 0.2 : (1 - p) ** 1.2;
      });
    }
    this.renderer.render(this.scene, cam);
  }
}
