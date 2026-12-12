// The capsule wall. One capsule is one PoCT test, two halves are the two
// things being checked. Thousands of capsules, so both halves are instanced.
import * as THREE from 'three';
import type { Capsule } from '../data/program';

export type Lens = 0 | 1 | 2 | 3;
export interface Resolved {
  resent: boolean;
  lab: boolean;
  repeat: boolean;
}
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface ColumnMark {
  m: number;
  x: number;
  w: number;
  base: number;
  top: number;
}

const PX = 2.14;
const PY = 1.12;
const GAP = 1.2;

const col = (hex: string) => new THREE.Color(hex);
// Colours follow the dashboard tokens (gowild/site/tokens.css).
const PAL = {
  calmL: col('#4f5d78'),
  calmR: col('#6d7b96'),
  message: col('#7fb2ff'),
  record: col('#f4efe6'),
  pos: col('#ff8a73'),
  neg: col('#9ba7b9'),
  amber: col('#ffb547'),
  empty: col('#1a2740'),
  quiet: col('#33415c'),
  sealL: col('#2bbf9a'),
  sealR: col('#3ce3b8'),
  signal: col('#ffb547'),
  acted: col('#3ce3b8'),
};

interface Cap extends Capsule {
  k: number;
  wx: number;
  wy: number;
  fx: number;
  fy: number;
  fs: number;
  x: number;
  y: number;
  z: number;
  s: number;
  g: number;
  tx: number;
  ty: number;
  tz: number;
  ts: number;
  tg: number;
  delay: number;
  drop: boolean;
  hot: boolean;
  phase: number;
}

function halfGeometry(side: 1 | -1): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0.1, -0.42);
  s.lineTo(0.5, -0.42);
  s.absarc(0.5, 0, 0.42, -Math.PI / 2, Math.PI / 2, false);
  s.lineTo(0.1, 0.42);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.3,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2,
    curveSegments: 7,
  });
  g.translate(0, 0, -0.15);
  if (side === -1) g.rotateZ(Math.PI);
  return g;
}

export interface WallOptions {
  still: boolean;
  onLayout?: (marks: ColumnMark[]) => void;
}

export class Wall {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(26, 1, 1, 4000);
  private left: THREE.InstancedMesh;
  private right: THREE.InstancedMesh;
  private ghostL: THREE.InstancedMesh;
  private ghostR: THREE.InstancedMesh;
  private caps: Cap[];
  private ghosts: { cap: number; n: number; p: number }[] = [];
  private byMonth: number[][] = [];
  private active = new Set<number>();
  private hot: number[] = [];
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
  private revealed = -1;
  private focus: number | null = null;
  private lens: Lens = 0;
  private resolved: Resolved[] = [];
  private approved: boolean[] = [];
  private signals: { open: number; acted: number }[] = [];
  private cols = 3;
  private wallW = 1;
  private wallH = 1;
  private ppu = 1;
  private viewH = 1;
  private raf = 0;
  private last = 0;
  private t = 0;
  private disposed = false;
  private m4 = new THREE.Matrix4();
  private tmp = new THREE.Color();

  constructor(
    private canvas: HTMLCanvasElement,
    capsules: Capsule[],
    private opts: WallOptions,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.setClearColor(0x000000, 0);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x3346ff, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(-0.5, 0.9, 1.2);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xfff1dd, 0.5);
    rim.position.set(0.8, -0.4, 0.6);
    this.scene.add(rim);

    const months = capsules.reduce((n, c) => Math.max(n, c.m + 1), 0);
    for (let m = 0; m < months; m++) {
      this.byMonth.push([]);
      this.resolved.push({ resent: false, lab: false, repeat: false });
    }
    this.caps = capsules.map((c, i) => {
      const k = this.byMonth[c.m].length;
      this.byMonth[c.m].push(i);
      return {
        ...c, k, wx: 0, wy: 0, fx: 0, fy: 0, fs: 1,
        x: 0, y: 0, z: 0, s: 0, g: 0, tx: 0, ty: 0, tz: 0, ts: 0, tg: 0,
        delay: 0, drop: false, hot: false, phase: (i * 0.618) % 6.283,
      };
    });
    this.caps.forEach((c, i) => {
      for (let n = 0; n < c.ghost; n++) this.ghosts.push({ cap: i, n, p: 0 });
    });

    const mat = new THREE.MeshStandardMaterial({ roughness: 0.36, metalness: 0.04 });
    const n = this.caps.length;
    this.left = new THREE.InstancedMesh(halfGeometry(-1), mat, n);
    this.right = new THREE.InstancedMesh(halfGeometry(1), mat, n);
    const ghostMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.3, transparent: true, opacity: 0.62, depthWrite: false, emissive: 0x9fb0ff, emissiveIntensity: 0.35,
    });
    const gn = Math.max(1, this.ghosts.length);
    this.ghostL = new THREE.InstancedMesh(halfGeometry(-1), ghostMat, gn);
    this.ghostR = new THREE.InstancedMesh(halfGeometry(1), ghostMat, gn);
    for (const mesh of [this.left, this.right, this.ghostL, this.ghostR]) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
    }
    this.ghostL.renderOrder = 2;
    this.ghostR.renderOrder = 2;
    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < n; i++) {
      this.left.setColorAt(i, white);
      this.right.setColorAt(i, white);
    }

    this.resize();
    window.addEventListener('resize', this.resize);
    this.last = performance.now();
    if (!opts.still) this.raf = requestAnimationFrame(this.frame);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    this.renderer.dispose();
  }

  setInsets(insets: Insets) {
    this.insets = insets;
    this.resize();
  }

  /** Months up to this index are on the wall. */
  setRevealed(index: number, animate = true) {
    if (index === this.revealed) return;
    const from = this.revealed;
    this.revealed = index;
    if (animate && !this.opts.still && index > from) {
      for (let m = from + 1; m <= index; m++) {
        for (const i of this.byMonth[m] ?? []) {
          const c = this.caps[i];
          const row = Math.floor(c.k / this.cols);
          c.x = c.wx;
          c.y = c.wy + 26 + ((i * 37) % 23);
          c.z = 0;
          c.s = 0;
          c.g = 0;
          c.drop = true;
          c.delay = row * 0.006 + ((i * 13) % 10) * 0.012;
        }
      }
    }
    // Without animation the wall is placed at once, so it is complete on the first frame.
    this.retarget(!animate);
  }

  setFocus(m: number | null) {
    if (m === this.focus) return;
    this.focus = m;
    this.layoutFocus();
    this.retarget();
  }

  setLens(lens: Lens) {
    if (lens === this.lens) return;
    this.lens = lens;
    this.retarget();
  }

  setResolved(list: Resolved[]) {
    let changed = false;
    list.forEach((r, m) => {
      const cur = this.resolved[m];
      if (cur && (cur.resent !== r.resent || cur.lab !== r.lab || cur.repeat !== r.repeat)) {
        this.resolved[m] = { ...r };
        changed = true;
      }
    });
    if (changed) this.retarget();
  }

  /** How many signals each month holds: glowing while open, mint once acted on. */
  setSignals(list: { open: number; acted: number }[]) {
    this.signals = list.map((x) => ({ ...x }));
    this.retarget();
  }

  /** Months whose note a named person has approved turn mint on the wall. */
  setApproved(list: boolean[]) {
    if (list.length === this.approved.length && list.every((v, i) => v === this.approved[i])) return;
    this.approved = [...list];
    this.retarget();
  }

  /** A ripple through one month, when its note is approved. */
  pulse(m: number) {
    if (this.opts.still) return;
    for (const i of this.byMonth[m] ?? []) {
      const c = this.caps[i];
      c.s = c.ts * 1.7;
      c.z = c.tz + 3;
      this.active.add(i);
    }
  }

  private resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const availW = Math.max(200, w - this.insets.left - this.insets.right);
    const availH = Math.max(200, h - this.insets.top - this.insets.bottom);
    const months = this.byMonth.length;
    const tallest = Math.max(...this.byMonth.map((l) => l.length));
    // Pick the column width that makes capsules largest on this screen.
    let best = { cols: 3, ppu: 0, W: 1, H: 1 };
    for (let cols = 2; cols <= 8; cols++) {
      const W = months * (cols * PX + GAP) - GAP;
      const H = Math.ceil(tallest / cols) * PY;
      const ppu = Math.min(availW / W, availH / H);
      if (ppu > best.ppu) best = { cols, ppu, W, H };
    }
    this.cols = best.cols;
    this.wallW = best.W;
    this.wallH = best.H;
    this.ppu = best.ppu;
    this.viewH = availH / best.ppu;
    for (const c of this.caps) {
      c.wx = c.m * (this.cols * PX + GAP) + (c.k % this.cols) * PX + PX / 2;
      c.wy = Math.floor(c.k / this.cols) * PY + PY / 2;
    }
    // Camera: straight on, the wall sitting on the bottom of the free area.
    const visibleH = h / this.ppu;
    const d = visibleH / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    const cx = this.insets.left + availW / 2;
    const baseY = h - this.insets.bottom;
    const camX = this.wallW / 2 - (cx - w / 2) / this.ppu;
    const camY = (baseY - h / 2) / this.ppu;
    this.camera.position.set(camX, camY, d);
    this.camera.lookAt(camX, camY, 0);
    this.camera.near = d * 0.2;
    this.camera.far = d * 3;
    this.camera.updateProjectionMatrix();
    this.layoutFocus();
    this.retarget(true);
    if (this.opts.onLayout) {
      const colW = this.cols * PX;
      this.opts.onLayout(
        this.byMonth.map((list, m) => {
          const x0 = m * (colW + GAP);
          return {
            m,
            x: this.insets.left + (availW - this.wallW * this.ppu) / 2 + (x0 + colW / 2) * this.ppu,
            w: colW * this.ppu,
            base: baseY,
            top: baseY - Math.ceil(list.length / this.cols) * PY * this.ppu,
          };
        }),
      );
    }
  };

  /** The month in focus comes forward as one large block of capsules. */
  private layoutFocus() {
    if (this.focus === null) return;
    const list = this.byMonth[this.focus] ?? [];
    const n = list.length;
    if (!n) return;
    const W = this.wallW * 0.94;
    const H = this.viewH * 0.97;
    let best = { cols: 1, s: 0 };
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const s = Math.min(W / (cols * PX), H / (rows * PY));
      if (s > best.s) best = { cols, s };
    }
    const s = Math.min(best.s, 9);
    const rows = Math.ceil(n / best.cols);
    const x0 = this.wallW / 2 - (best.cols * PX * s) / 2;
    const y0 = H / 2 - (rows * PY * s) / 2;
    list.forEach((i, k) => {
      const c = this.caps[i];
      c.fx = x0 + ((k % best.cols) + 0.5) * PX * s;
      c.fy = y0 + (rows - 1 - Math.floor(k / best.cols) + 0.5) * PY * s;
      c.fs = s * 0.94;
    });
  }

  /** The top capsules of a month stand for its signals: 1 open, 2 acted on, 0 none. */
  private signalState(c: Cap): 0 | 1 | 2 {
    const sg = this.signals[c.m];
    if (!sg) return 0;
    const rank = this.byMonth[c.m].length - 1 - c.k;
    if (rank < sg.open) return 1;
    if (rank < sg.open + sg.acted) return 2;
    return 0;
  }

  private paint(c: Cap, i: number) {
    const sealed = this.approved[c.m];
    let L = sealed ? PAL.sealL : PAL.calmL;
    let R = sealed ? PAL.sealR : PAL.calmR;
    const split = c.res !== 'X' && c.lab !== '-' && c.res !== c.lab;
    const resCol = c.res === 'P' ? PAL.pos : c.res === 'N' ? PAL.neg : PAL.amber;
    const labCol = c.lab === 'P' ? PAL.pos : PAL.neg;
    if (this.lens === 0) {
      const st = this.signalState(c);
      if (st === 1) {
        L = PAL.signal;
        R = PAL.signal;
      } else if (st === 2) {
        L = PAL.acted;
        R = PAL.record;
      }
    } else if (this.lens === 1) {
      L = PAL.message;
      R = PAL.record;
    } else if (this.lens === 2) {
      if (c.lab === '-') {
        L = PAL.quiet;
        R = PAL.empty;
      } else {
        L = resCol;
        R = labCol;
      }
    } else {
      if (c.rep) {
        L = PAL.amber;
        R = c.res === 'X' ? PAL.amber : PAL.neg;
      } else {
        L = PAL.quiet;
        R = PAL.quiet;
      }
    }
    const dim = this.focus !== null ? (this.focus === c.m ? 1 : 0.5) : 1;
    this.left.setColorAt(i, this.tmp.copy(L).multiplyScalar(dim));
    this.right.setColorAt(i, this.tmp.copy(R).multiplyScalar(dim));
  }

  private retarget(snap = false) {
    const still = snap || this.opts.still;
    this.hot = [];
    for (let i = 0; i < this.caps.length; i++) {
      const c = this.caps[i];
      const shown = c.m <= this.revealed;
      const focused = this.focus === c.m;
      const st = shown && this.lens === 0 ? this.signalState(c) : 0;
      const split = c.res !== 'X' && c.lab !== '-' && c.res !== c.lab;
      c.hot = st === 1 && (this.focus === null || focused);
      // A signal capsule stands proud of the wall, stacked above its month.
      const rank = this.byMonth[c.m].length - 1 - c.k;
      const lift = st ? (rank + 1) * 3.4 + 1.2 : 0;
      c.tx = st ? c.m * (this.cols * PX + GAP) + (this.cols * PX) / 2 : c.wx;
      c.ty = st ? Math.ceil(this.byMonth[c.m].length / this.cols) * PY + lift : c.wy;
      c.tz = st ? 3 : 0;
      c.ts = !shown ? 0 : st === 1 ? 2.9 : st === 2 ? 2.4 : 1;
      c.tg = st === 1 ? 0.5 : split && this.lens === 2 ? 0.5 : 0;
      if (c.hot) this.hot.push(i);
      this.paint(c, i);
      if (still && !c.drop) {
        c.x = c.tx;
        c.y = c.ty;
        c.z = c.tz;
        c.s = c.ts;
        c.g = c.tg;
        this.write(i, 1);
      } else {
        this.active.add(i);
      }
    }
    if (this.left.instanceColor) this.left.instanceColor.needsUpdate = true;
    if (this.right.instanceColor) this.right.instanceColor.needsUpdate = true;
    if (still) {
      for (const g of this.ghosts) g.p = this.lens === 1 ? 0 : 1;
      this.writeGhosts();
      this.flush();
      if (this.opts.still) this.renderer.render(this.scene, this.camera);
    }
  }

  private write(i: number, wobble: number) {
    const c = this.caps[i];
    const s = c.s * wobble;
    const e = this.m4.elements;
    this.m4.identity();
    e[0] = s;
    e[5] = s;
    e[10] = s;
    e[13] = c.y;
    e[14] = c.z;
    e[12] = c.x + (c.g * s) / 2;
    this.right.setMatrixAt(i, this.m4);
    e[12] = c.x - (c.g * s) / 2;
    this.left.setMatrixAt(i, this.m4);
  }

  private writeGhosts() {
    const show = this.lens === 1;
    this.ghosts.forEach((g, gi) => {
      const c = this.caps[g.cap];
      const fade = 1 - g.p;
      const visible = show && c.s > 0.01 && fade > 0.02 && (this.focus === null || this.focus === c.m);
      const s = visible ? c.s * (0.55 + 0.45 * fade) : 0;
      const bob = this.opts.still ? 0 : Math.sin(this.t * 2.4 + c.phase) * 0.08;
      const ox = (0.62 + g.n * 0.3 + bob) * fade * c.s;
      const oy = (0.5 + g.n * 0.3 + bob) * fade * c.s;
      const e = this.m4.elements;
      this.m4.identity();
      e[0] = s;
      e[5] = s;
      e[10] = s;
      e[13] = c.y + oy;
      e[14] = c.z + 0.5 * c.s + 0.2;
      e[12] = c.x + ox;
      this.ghostR.setMatrixAt(gi, this.m4);
      this.ghostL.setMatrixAt(gi, this.m4);
    });
    this.ghostL.instanceMatrix.needsUpdate = true;
    this.ghostR.instanceMatrix.needsUpdate = true;
  }

  private flush() {
    this.left.instanceMatrix.needsUpdate = true;
    this.right.instanceMatrix.needsUpdate = true;
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    const k = 1 - Math.exp(-dt * 8.5);
    for (const i of this.active) {
      const c = this.caps[i];
      if (c.delay > 0) {
        c.delay -= dt;
        continue;
      }
      if (c.drop) {
        c.drop = false;
        c.s = c.ts;
      }
      c.x += (c.tx - c.x) * k;
      c.y += (c.ty - c.y) * k;
      c.z += (c.tz - c.z) * k;
      c.s += (c.ts - c.s) * k;
      c.g += (c.tg - c.g) * k;
      if (
        Math.abs(c.tx - c.x) + Math.abs(c.ty - c.y) + Math.abs(c.tz - c.z) < 0.02 &&
        Math.abs(c.ts - c.s) < 0.004 &&
        Math.abs(c.tg - c.g) < 0.004
      ) {
        c.x = c.tx;
        c.y = c.ty;
        c.z = c.tz;
        c.s = c.ts;
        c.g = c.tg;
        this.active.delete(i);
      }
      if (!c.hot) this.write(i, 1);
    }
    // Capsules waiting for a person breathe until someone confirms them.
    for (const i of this.hot) {
      const c = this.caps[i];
      if (c.delay > 0) continue;
      this.write(i, 1 + 0.16 * Math.sin(this.t * 4.2 + c.phase));
    }
    for (const g of this.ghosts) {
      // Resent messages are merged automatically; lens 1 shows them before the merge.
      const target = this.lens === 1 ? 0 : 1;
      g.p += (target - g.p) * (1 - Math.exp(-dt * 5));
    }
    this.writeGhosts();
    this.flush();
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.frame);
  };
}
