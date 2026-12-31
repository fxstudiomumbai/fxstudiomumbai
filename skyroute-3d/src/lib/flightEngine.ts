/* eslint-disable @typescript-eslint/no-explicit-any */
import Globe from "globe.gl";
import * as THREE from "three";
import { COUNTRY_FEATURES, haversineKm, type CountryFeature, type Place } from "../data/places";

export type FlightStatus = "flying" | "paused" | "layover" | "done";

export interface FlightInfo {
  status: FlightStatus;
  from: Place;
  to: Place;
  legIndex: number;
  legCount: number;
  progress: number; // 0..1 for current leg
  distanceKm: number;
  flownKm: number;
  altitudeKm: number;
  speedKmh: number;
  etaMin: number;
  elapsedMin: number;
  lat: number;
  lng: number;
  color: string;
}

export interface EngineCallbacks {
  onCountryClick: (name: string, feature: CountryFeature) => void;
  onCountryHover: (name: string | null) => void;
  onFlight: (info: FlightInfo | null) => void;
  onReady: () => void;
}

interface Leg {
  from: Place;
  to: Place;
  color: string;
  dist: number;
  duration: number;
  curve: THREE.CatmullRomCurve3;
  core: THREE.Mesh;
  glow: THREE.Mesh;
  indexPerSeg: number;
  segs: number;
  maxAlt: number;
}

const LEG_COLORS = ["#38e1ff", "#ffb84d", "#ff6fae", "#a78bfa", "#5dff9e", "#ff7a59"];
const PALETTE = ["#2e7d6b", "#3c8d73", "#4b9a6f", "#2f7a83", "#5c9d5a", "#6fa35f", "#3a8579", "#7ba56a"];
const RAD = Math.PI / 180;

function hash(str: string) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

function toUnit(p: { lat: number; lng: number }) {
  const la = p.lat * RAD;
  const ln = p.lng * RAD;
  return new THREE.Vector3(Math.cos(la) * Math.cos(ln), Math.cos(la) * Math.sin(ln), Math.sin(la));
}

function fromUnit(v: THREE.Vector3) {
  return { lat: Math.asin(THREE.MathUtils.clamp(v.z, -1, 1)) / RAD, lng: Math.atan2(v.y, v.x) / RAD };
}

function slerp(a: THREE.Vector3, b: THREE.Vector3, t: number) {
  const omega = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
  const so = Math.sin(omega);
  if (so < 1e-5) return a.clone();
  const s1 = Math.sin((1 - t) * omega) / so;
  const s2 = Math.sin(t * omega) / so;
  return a.clone().multiplyScalar(s1).add(b.clone().multiplyScalar(s2)).normalize();
}

/** climb - cruise - descent altitude profile (0..1) */
function profile(t: number) {
  return Math.tanh(Math.sin(Math.PI * t) * 2.2) / Math.tanh(2.2);
}

function ease(t: number) {
  const e = 0.5 - Math.cos(Math.PI * t) / 2;
  return 0.55 * t + 0.45 * e;
}

function haloTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.2, "rgba(120,220,255,0.55)");
  g.addColorStop(0.55, "rgba(60,160,255,0.16)");
  g.addColorStop(1, "rgba(60,160,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

function buildPlane() {
  const g = new THREE.Group();
  const white = new THREE.MeshPhongMaterial({
    color: 0xf5f8fc,
    shininess: 90,
    specular: 0x8899aa,
    emissive: 0x2a3a4e,
    side: THREE.DoubleSide,
  });
  const accent = new THREE.MeshPhongMaterial({ color: 0xff4a3d, emissive: 0x551510, side: THREE.DoubleSide });
  const dark = new THREE.MeshPhongMaterial({ color: 0x1d2733, emissive: 0x0a1018, shininess: 60 });

  // fuselage (nose points to +Z)
  const fus = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 3.6, 8, 18), white);
  fus.rotation.x = Math.PI / 2;
  g.add(fus);

  // cockpit windows
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.34), dark);
  cockpit.position.set(0, 0.28, 1.85);
  cockpit.rotation.x = -0.45;
  g.add(cockpit);

  // belly stripe
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.435, 0.435, 2.4, 18, 1, true), accent);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.z = -0.1;
  stripe.scale.set(1, 1, 0.98);
  g.add(stripe);

  // wings
  const ws = new THREE.Shape();
  ws.moveTo(0, 1.0);
  ws.lineTo(3.6, -1.0);
  ws.lineTo(3.6, -1.6);
  ws.lineTo(0, -0.8);
  ws.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(ws, { depth: 0.11, bevelEnabled: false });
  wingGeo.rotateX(Math.PI / 2);
  const wr = new THREE.Mesh(wingGeo, white);
  wr.position.set(0, -0.12, 0.3);
  const wl = wr.clone();
  wl.scale.x = -1;
  g.add(wr, wl);

  // horizontal stabilisers
  const sr = new THREE.Mesh(wingGeo, white);
  sr.scale.set(0.38, 0.6, 0.38);
  sr.position.set(0, 0.0, -1.85);
  const sl = sr.clone();
  sl.scale.x = -0.38;
  g.add(sr, sl);

  // vertical fin
  const fs = new THREE.Shape();
  fs.moveTo(0, 0);
  fs.lineTo(1.1, 0);
  fs.lineTo(0.6, 1.25);
  fs.lineTo(0.25, 1.25);
  fs.closePath();
  const finGeo = new THREE.ExtrudeGeometry(fs, { depth: 0.09, bevelEnabled: false });
  finGeo.rotateY(Math.PI / 2);
  const fin = new THREE.Mesh(finGeo, accent);
  fin.position.set(-0.045, 0.3, -1.25);
  g.add(fin);

  // engines
  for (const sx of [-1, 1]) {
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 1.1, 14), white);
    eng.rotation.x = Math.PI / 2;
    eng.position.set(sx * 1.3, -0.42, 0.7);
    g.add(eng);
    const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 14), dark);
    intake.rotation.x = Math.PI / 2;
    intake.position.set(sx * 1.3, -0.42, 1.27);
    g.add(intake);
  }

  // navigation lights
  const red = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true }),
  );
  red.position.set(-3.6, -0.06, -1.3);
  const green = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x20ff60, transparent: true }),
  );
  green.position.set(3.6, -0.06, -1.3);
  g.add(red, green);

  return { model: g, navLights: [red, green] };
}

export class FlightEngine {
  private globe: any;
  private el: HTMLElement;
  private cb: EngineCallbacks;
  private group = new THREE.Group();
  private planeRig = new THREE.Group();
  private planeModel: THREE.Group;
  private navLights: THREE.Mesh[];
  private halo: THREE.Sprite;
  private legs: Leg[] = [];
  private stops: Place[] = [];
  private idx = -1;
  private t = 0;
  private status: FlightStatus | "idle" = "idle";
  private layover = 0;
  private paused = false;
  private speed = 1;
  private follow = false;
  private autoRotate = true;
  private showNames = false;
  private hover: CountryFeature | null = null;
  private fromName: string | null = null;
  private toName: string | null = null;
  private raf = 0;
  private last = performance.now();
  private lastEmit = 0;
  private ro: ResizeObserver;
  private disposed = false;

  constructor(el: HTMLElement, cb: EngineCallbacks) {
    this.el = el;
    this.cb = cb;

    const globe: any = new (Globe as any)(el, { animateIn: true });
    this.globe = globe;

    globe
      .backgroundColor("rgba(0,0,0,0)")
      .width(el.clientWidth)
      .height(el.clientHeight)
      .showAtmosphere(true)
      .atmosphereColor("#5ab4ff")
      .atmosphereAltitude(0.22)
      .showGraticules(true)
      .polygonsData(COUNTRY_FEATURES)
      .polygonCapColor((d: any) => this.capColor(d))
      .polygonSideColor(() => "rgba(30,80,110,0.55)")
      .polygonStrokeColor(() => "rgba(190,228,255,0.5)")
      .polygonAltitude((d: any) => this.altitude(d))
      .polygonsTransitionDuration(220)
      .polygonLabel((d: any) => this.tooltip(d))
      .onPolygonHover((d: any) => {
        this.hover = d || null;
        this.refreshPolygons();
        this.cb.onCountryHover(d ? d.properties.name : null);
      })
      .onPolygonClick((d: any) => {
        if (d) this.cb.onCountryClick(d.properties.name, d as CountryFeature);
      })
      .pointerEventsFilter((_o: any, d: any) => !(d && d.kind))
      .pointRadius(0.42)
      .pointAltitude(0.012)
      .pointResolution(14)
      .pointColor((d: any) => d.color)
      .pointLabel(() => "")
      .labelText((d: any) => d.text)
      .labelSize((d: any) => d.size)
      .labelColor((d: any) => d.color)
      .labelLat((d: any) => d.lat)
      .labelLng((d: any) => d.lng)
      .labelAltitude((d: any) => d.alt)
      .labelIncludeDot((d: any) => d.kind === "stop")
      .labelDotRadius(0)
      .labelResolution(2)
      .labelLabel(() => "")
      .labelsTransitionDuration(0)
      .ringColor((d: any) => (t: number) => {
        const c = new THREE.Color(d.color);
        return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${Math.max(0, 1 - t)})`;
      })
      .ringMaxRadius(5.5)
      .ringPropagationSpeed(3)
      .ringRepeatPeriod(900)
      .ringAltitude(0.006)
      .onGlobeReady(() => this.cb.onReady());

    // ocean material
    const mat = globe.globeMaterial();
    mat.color.set("#0a2d57");
    mat.emissive.set("#041a36");
    mat.specular.set("#2a6bb0");
    mat.shininess = 18;

    // controls
    const controls = globe.controls();
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.45;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 112;
    controls.maxDistance = 650;
    controls.zoomSpeed = 0.9;
    globe.pointOfView({ lat: 22, lng: 40, altitude: 2.4 }, 0);

    // scene extras
    const scene: THREE.Scene = globe.scene();
    scene.add(this.buildStars());
    scene.add(this.group);

    const { model, navLights } = buildPlane();
    this.planeModel = model;
    this.navLights = navLights;
    this.planeRig.add(model);
    const spriteMat = new THREE.SpriteMaterial({
      map: haloTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.halo = new THREE.Sprite(spriteMat);
    this.halo.scale.set(16, 16, 1);
    this.planeRig.add(this.halo);
    this.planeRig.visible = false;
    this.group.add(this.planeRig);
    this.noRaycast(this.group);

    this.ro = new ResizeObserver(() => {
      globe.width(el.clientWidth).height(el.clientHeight);
    });
    this.ro.observe(el);

    this.updateMarkers();
    this.raf = requestAnimationFrame(this.tick);
  }

  /* ---------- helpers ---------- */

  private noRaycast(obj: THREE.Object3D) {
    obj.traverse((o) => {
      (o as any).raycast = () => {};
    });
  }

  private buildStars() {
    const n = 2600;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = 900 + Math.random() * 60;
      const s = Math.sqrt(1 - u * u);
      pos[i * 3] = r * s * Math.cos(th);
      pos[i * 3 + 1] = r * u;
      pos[i * 3 + 2] = r * s * Math.sin(th);
      const b = 0.55 + Math.random() * 0.45;
      const tint = Math.random();
      col[i * 3] = b * (tint > 0.85 ? 1 : 0.85);
      col[i * 3 + 1] = b * 0.9;
      col[i * 3 + 2] = b * (tint < 0.3 ? 1 : 0.95);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ size: 1.8, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    (pts as any).raycast = () => {};
    return pts;
  }

  private capColor(d: any) {
    const name: string = d.properties.name;
    if (name === this.fromName) return "#19c6ff";
    if (name === this.toName) return "#ff9a2e";
    if (d === this.hover) return "#ffd95a";
    if (name === "Antarctica") return "#dfe9f2";
    return PALETTE[hash(name) % PALETTE.length];
  }

  private altitude(d: any) {
    const name: string = d.properties.name;
    if (d === this.hover) return 0.032;
    if (name === this.fromName || name === this.toName) return 0.022;
    return 0.006;
  }

  private tooltip(d: any) {
    const name = d.properties.name;
    const km2 = Math.round(d.areaSr * 6371 * 6371);
    return `<div class="globe-tip"><div class="globe-tip-name">${name}</div><div class="globe-tip-sub">≈ ${km2.toLocaleString()} km² · click to select</div></div>`;
  }

  private refreshPolygons() {
    this.globe
      .polygonCapColor((d: any) => this.capColor(d))
      .polygonAltitude((d: any) => this.altitude(d));
  }

  /* ---------- public API ---------- */

  setSelection(from: string | null, to: string | null) {
    this.fromName = from;
    this.toName = to;
    this.refreshPolygons();
  }

  setPaused(p: boolean) {
    this.paused = p;
  }

  setSpeed(s: number) {
    this.speed = s;
  }

  setFollow(f: boolean) {
    this.follow = f;
    this.applyAutoRotate();
  }

  setAutoRotate(a: boolean) {
    this.autoRotate = a;
    this.applyAutoRotate();
  }

  private applyAutoRotate() {
    this.globe.controls().autoRotate = this.autoRotate && !this.follow;
  }

  setShowNames(v: boolean) {
    this.showNames = v;
    this.updateMarkers();
  }

  focus(lat: number, lng: number, altitude = 1.5, ms = 1200) {
    this.globe.pointOfView({ lat, lng, altitude }, ms);
  }

  resetView() {
    this.globe.pointOfView({ lat: 22, lng: 40, altitude: 2.4 }, 1200);
  }

  clearTrip() {
    this.disposeLegs();
    this.stops = [];
    this.idx = -1;
    this.status = "idle";
    this.planeRig.visible = false;
    this.updateMarkers();
    this.cb.onFlight(null);
  }

  startTrip(stops: Place[]) {
    this.disposeLegs();
    this.stops = stops;
    if (stops.length < 2) {
      this.clearTrip();
      return;
    }
    for (let i = 0; i < stops.length - 1; i++) {
      this.legs.push(this.buildLeg(stops[i], stops[i + 1], LEG_COLORS[i % LEG_COLORS.length]));
    }
    this.idx = 0;
    this.t = 0;
    this.layover = 0;
    this.status = "flying";
    this.planeRig.visible = true;
    this.updateMarkers();
    this.focusLeg(0);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.disposeLegs();
    try {
      this.globe._destructor?.();
    } catch {
      /* ignore */
    }
    this.el.innerHTML = "";
  }

  /* ---------- flight building ---------- */

  private disposeLegs() {
    // remove all leg visuals (tagged with userData.leg)
    const toRemove: THREE.Object3D[] = [];
    this.group.children.forEach((c) => {
      if ((c as any).userData.leg) toRemove.push(c);
    });
    toRemove.forEach((c) => {
      this.group.remove(c);
      c.traverse((o: any) => {
        o.geometry?.dispose?.();
        o.material?.dispose?.();
      });
    });
    this.legs = [];
  }

  private buildLeg(from: Place, to: Place, color: string): Leg {
    const dist = haversineKm(from, to);
    const N = 200;
    const maxAlt = THREE.MathUtils.clamp((dist / 20000) * 0.34, 0.035, 0.3);
    const a = toUnit(from);
    const b = toUnit(to);
    const pts: THREE.Vector3[] = [];
    const ground: THREE.Vector3[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const { lat, lng } = fromUnit(slerp(a, b, t));
      const c = this.globe.getCoords(lat, lng, maxAlt * profile(t) + 0.004);
      pts.push(new THREE.Vector3(c.x, c.y, c.z));
      const gc = this.globe.getCoords(lat, lng, 0.003);
      ground.push(new THREE.Vector3(gc.x, gc.y, gc.z));
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    curve.arcLengthDivisions = 800;

    const segs = 380;
    const radial = 8;
    const coreGeo = new THREE.TubeGeometry(curve, segs, 0.17, radial, false);
    const glowGeo = new THREE.TubeGeometry(curve, segs, 0.55, radial, false);
    const plannedGeo = new THREE.TubeGeometry(curve, 160, 0.07, 5, false);

    const core = new THREE.Mesh(
      coreGeo,
      new THREE.MeshBasicMaterial({ color, toneMapped: false }),
    );
    const glow = new THREE.Mesh(
      glowGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const planned = new THREE.Mesh(
      plannedGeo,
      new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.28, depthWrite: false }),
    );
    const groundLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ground),
      new THREE.LineDashedMaterial({ color: "#ffffff", dashSize: 0.9, gapSize: 0.9, transparent: true, opacity: 0.4 }),
    );
    groundLine.computeLineDistances();

    const indexPerSeg = radial * 6;
    core.geometry.setDrawRange(0, 0);
    glow.geometry.setDrawRange(0, 0);

    for (const o of [core, glow, planned, groundLine]) {
      o.userData.leg = true;
      (o as any).raycast = () => {};
      this.group.add(o);
    }

    const duration = THREE.MathUtils.clamp(dist / 1500, 4.5, 14);
    return { from, to, color, dist, duration, curve, core, glow, indexPerSeg, segs, maxAlt };
  }

  private focusLeg(i: number) {
    const leg = this.legs[i];
    if (!leg) return;
    const mid = fromUnit(slerp(toUnit(leg.from), toUnit(leg.to), 0.5));
    const altitude = THREE.MathUtils.clamp(0.8 + leg.dist / 8500, 1.25, 2.9);
    this.globe.pointOfView({ lat: mid.lat, lng: mid.lng, altitude }, 1600);
  }

  private updateMarkers() {
    const cur = this.legs[this.idx];
    const points = this.stops.map((s, i) => ({
      lat: s.lat,
      lng: s.lng,
      kind: "stop",
      color: LEG_COLORS[Math.min(i, Math.max(0, this.stops.length - 2)) % LEG_COLORS.length],
    }));
    this.globe.pointsData(points);

    const rings = cur
      ? [
          { lat: cur.from.lat, lng: cur.from.lng, color: cur.color },
          { lat: cur.to.lat, lng: cur.to.lng, color: cur.color },
        ]
      : [];
    this.globe.ringsData(rings);

    const labels: any[] = [];
    if (this.showNames) {
      for (const f of COUNTRY_FEATURES) {
        if (f.areaSr < 0.0004 || f.properties.name === "Antarctica") continue;
        labels.push({
          lat: f.centroid[1],
          lng: f.centroid[0],
          text: f.properties.name,
          size: 0.28 + Math.sqrt(f.areaSr) * 1.9,
          color: "rgba(255,255,255,0.88)",
          alt: 0.012,
          kind: "country",
        });
      }
    }
    for (const s of this.stops) {
      labels.push({
        lat: s.lat,
        lng: s.lng,
        text: s.name,
        size: 1.05,
        color: "#ffffff",
        alt: 0.03,
        kind: "stop",
      });
    }
    this.globe.labelsData(labels);
  }

  /* ---------- animation loop ---------- */

  private tick = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;

    // blinking nav lights
    const blink = Math.sin(now / 160) > 0.3 ? 1 : 0.15;
    this.navLights.forEach((l) => ((l.material as THREE.MeshBasicMaterial).opacity = blink));

    const leg = this.legs[this.idx];
    if (!leg || this.status === "idle") return;

    if (!this.paused) {
      if (this.status === "flying") {
        this.t += (dt * this.speed) / leg.duration;
        if (this.t >= 1) {
          this.t = 1;
          this.status = "layover";
          this.layover = 0;
        }
      } else if (this.status === "layover") {
        this.layover += dt * this.speed;
        if (this.layover > 1.1) {
          if (this.idx < this.legs.length - 1) {
            this.idx++;
            this.t = 0;
            this.status = "flying";
            this.updateMarkers();
            if (!this.follow) this.focusLeg(this.idx);
          } else {
            this.status = "done";
          }
        }
      }
    }

    // progress visuals for all legs
    this.legs.forEach((l, i) => {
      const p = i < this.idx ? 1 : i === this.idx ? ease(this.t) : 0;
      const count = Math.floor(p * l.segs) * l.indexPerSeg;
      const total = l.core.geometry.index!.count;
      const n = p >= 0.999 ? total : Math.min(total, count);
      l.core.geometry.setDrawRange(0, n);
      l.glow.geometry.setDrawRange(0, n);
    });

    const cur = this.legs[this.idx];
    const p = ease(this.t);
    const pos = cur.curve.getPointAt(p);
    const ahead = cur.curve.getPointAt(Math.min(1, p + 0.004));
    const behind = cur.curve.getPointAt(Math.max(0, p - 0.004));
    const dir = ahead.sub(behind).normalize();
    const up = pos.clone().normalize();
    const xAxis = new THREE.Vector3().crossVectors(up, dir).normalize();
    const yAxis = new THREE.Vector3().crossVectors(dir, xAxis).normalize();
    const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, dir);
    this.planeRig.position.copy(pos);
    this.planeRig.quaternion.setFromRotationMatrix(m);

    // scale plane with zoom so it is always readable
    const pov = this.globe.pointOfView();
    const s = THREE.MathUtils.clamp(pov.altitude * 0.85, 0.55, 2.3);
    this.planeModel.scale.setScalar(s);
    const pulse = 1 + Math.sin(now / 280) * 0.12;
    this.halo.scale.setScalar(14 * s * pulse);
    this.planeRig.visible = true;

    // camera follow
    if (this.follow) {
      const geo = this.globe.toGeoCoords({ x: pos.x, y: pos.y, z: pos.z });
      const k = 1 - Math.exp(-dt * 3.2);
      const dl = ((geo.lng - pov.lng + 540) % 360) - 180;
      this.globe.pointOfView(
        { lat: pov.lat + (geo.lat - pov.lat) * k, lng: pov.lng + dl * k, altitude: pov.altitude },
        0,
      );
    }

    // emit info (throttled)
    if (now - this.lastEmit > 60) {
      this.lastEmit = now;
      const geo = this.globe.toGeoCoords({ x: pos.x, y: pos.y, z: pos.z });
      const prof = profile(p);
      const etaMin = (cur.dist / 870) * 60 + 25;
      const status: FlightStatus = this.paused && this.status === "flying" ? "paused" : (this.status as FlightStatus);
      this.cb.onFlight({
        status,
        from: cur.from,
        to: cur.to,
        legIndex: this.idx,
        legCount: this.legs.length,
        progress: p,
        distanceKm: cur.dist,
        flownKm: cur.dist * p,
        altitudeKm: 11.3 * prof,
        speedKmh: status === "layover" || status === "done" ? 0 : 240 + 640 * Math.min(1, prof * 1.7),
        etaMin,
        elapsedMin: etaMin * p,
        lat: geo.lat,
        lng: ((geo.lng + 540) % 360) - 180,
        color: cur.color,
      });
    }
  };
}
