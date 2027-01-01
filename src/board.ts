// The board engine. React renders the notes in a normal grid; this class only
// sets their transform. It flies them in from around the headline, springs
// them to a new place when the list changes, drops the ones that leave, and
// strings the yellow thread from pin to pin.
import { calm, clamp, hiss, hop, mix, onFrame, play, pointer, SCALE, tone } from "./motion";

interface Card {
  id: string; el: HTMLElement;
  lx: number; ly: number; x: number; y: number; w: number; h: number; // where the grid put it
  ox: number; oy: number; or: number; vx: number; vy: number; vr: number; // spring offset
  sx: number; sy: number; // last drawn offset
  tilt: number; pinned: boolean;
}
interface Thread { d: number; o: number; v: number; mx: number; my: number; played: number }

// Where the first eight notes float around the headline: x, y, scale, turn.
const WIDE = [[0.055, 0.25, 0.8, -13], [0.95, 0.24, 0.8, 11], [0.1, 0.77, 0.92, 9], [0.9, 0.75, 0.94, -9], [0.43, 0.97, 0.62, -6], [0.57, 0.985, 0.62, 7], [1.0, 0.49, 0.58, 17], [0.0, 0.51, 0.58, -16]];
const PHONE = [[0.985, 0.15, 0.4, 13], [0.13, 0.655, 0.52, -11], [0.87, 0.655, 0.52, 10], [0.5, 0.655, 0.54, 3], [1.03, 0.545, 0.38, 16], [-0.03, 0.545, 0.38, -17], [0.5, 0.9, 0.6, -5], [0.66, 1.0, 0.5, 9]];
const SVG = "http://www.w3.org/2000/svg";

const tiltFor = (id: string) => {
  let n = 7;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) | 0;
  return ((Math.abs(n) % 5) - 2) * 0.9;
};

export class Board {
  private cards: Card[] = [];
  private threads: Thread[] = [];
  private cols = 4;
  private gust = performance.now() + 2500;
  private px = 0;
  private py = 0;
  private born = performance.now();
  private stop: () => void;
  private resize = () => this.measure();
  private watch: ResizeObserver;

  constructor(private grid: HTMLElement, private back: SVGSVGElement, private front: SVGSVGElement) {
    this.stop = onFrame((t, dt, v) => this.frame(t, dt, v));
    addEventListener("resize", this.resize);
    addEventListener("pointermove", this.pluck, { passive: true });
    this.watch = new ResizeObserver(this.resize);
    this.watch.observe(grid);
  }

  destroy() {
    this.stop();
    this.watch.disconnect();
    removeEventListener("resize", this.resize);
    removeEventListener("pointermove", this.pluck);
  }

  /** Call after React has changed the notes. `from` is where a new note was thrown from. */
  sync(from?: { id: string; x: number; y: number } | null) {
    const old = new Map(this.cards.map((c) => [c.id, c]));
    const els = [...this.grid.querySelectorAll<HTMLElement>("[data-card]")];
    const same = els.length === this.cards.length && els.every((e, i) => e.dataset.card === this.cards[i].id);
    if (same) return this.measure();

    const firstTime = !this.cards.length;
    const ids = new Set(els.map((e) => e.dataset.card));
    let n = 0;
    if (!calm()) this.cards.forEach((c) => { if (!ids.has(c.id)) this.drop(c, n++); });

    this.cards = els.map((el) => {
      const id = el.dataset.card!;
      const c = old.get(id);
      if (c) { c.el = el; return c; }
      return { id, el, lx: 0, ly: 0, x: 0, y: 0, w: 0, h: 0, ox: 0, oy: 0, or: 0, vx: 0, vy: 0, vr: 0, sx: 0, sy: 0, tilt: tiltFor(id), pinned: false };
    });
    const before = new Map([...old].map(([id, c]) => [id, [c.x + c.ox, c.y + c.oy]]));
    this.threads = [];
    this.measure();
    if (calm()) return;
    this.cards.forEach((c, i) => {
      const was = before.get(c.id);
      this.pin(c, false);
      const side = i % 2 ? 1 : -1;
      if (from?.id === c.id) { c.ox = from.x - c.x; c.oy = from.y - c.y; c.or = -16; }
      else if (was) { c.ox = was[0] - c.x; c.oy = was[1] - c.y; c.vr = side * 70; }
      else if (!firstTime) { c.ox = side * 50; c.oy = -420 - i * 70; c.or = side * 24; }
    });
  }

  /** Shake everything, for when the light comes back or a job is done. */
  jolt(hard = 1) {
    if (calm()) return;
    this.cards.forEach((c, i) => { c.vr += (i % 2 ? 1 : -1) * 150 * hard; c.vy -= 220 * hard; });
    this.threads.forEach((s) => { s.v += 240 * hard; });
  }
  nudge(id: string, v = 90) {
    const c = this.cards.find((x) => x.id === id);
    if (c && !calm()) c.vr += v;
  }

  private drop(c: Card, n: number) {
    const left = c.x + c.sx;
    const top = c.y + c.sy - scrollY;
    if (top > innerHeight || top + c.h < 0) return;
    const ghost = c.el.cloneNode(true) as HTMLElement;
    ghost.removeAttribute("id");
    ghost.removeAttribute("data-pinned");
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    Object.assign(ghost.style, { position: "fixed", left: `${left}px`, top: `${top}px`, width: `${c.w}px`, height: `${c.h}px`, margin: "0", zIndex: "30", transform: "none", visibility: "" });
    document.body.append(ghost);
    play(ghost, [
      { transform: `rotate(${c.tilt}deg)` },
      { transform: `rotate(${c.tilt + 14}deg)`, offset: 0.2, easing: "cubic-bezier(.5,0,.9,.5)" },
      { transform: `translate(${(n % 2 ? 1 : -1) * 60}px,${innerHeight}px) rotate(${n % 2 ? 70 : -60}deg)` },
    ], { duration: 800, delay: n * 45 }).then(() => ghost.remove());
  }

  private pin(c: Card, on: boolean) {
    c.pinned = on;
    c.el.toggleAttribute("data-pinned", on);
  }

  private measure() {
    const r = this.grid.getBoundingClientRect();
    this.cols = getComputedStyle(this.grid).gridTemplateColumns.split(" ").length;
    this.cards.forEach((c) => {
      c.lx = c.el.offsetLeft; c.ly = c.el.offsetTop;
      c.w = c.el.offsetWidth; c.h = c.el.offsetHeight;
      c.x = r.left + c.lx; c.y = r.top + scrollY + c.ly;
    });
    const n = Math.max(0, this.cards.length - 1);
    this.threads = Array.from({ length: n }, (_, i) => this.threads[i] ?? { d: 0, o: 0, v: 0, mx: 0, my: 0, played: 0 });
    for (const svg of [this.back, this.front]) {
      while (svg.children.length < n) {
        const p = document.createElementNS(SVG, "path");
        p.setAttribute("class", "th");
        p.setAttribute("pathLength", "1");
        svg.append(p);
      }
      while (svg.children.length > n) svg.lastChild!.remove();
    }
  }

  private pluck = (e: PointerEvent) => {
    const r = this.grid.getBoundingClientRect();
    if (r.top > innerHeight || r.bottom < 0) return;
    const now = performance.now();
    this.threads.forEach((s, i) => {
      if (!s.mx || Math.hypot(s.mx + r.left - e.clientX, s.my + r.top - e.clientY) > 46) return;
      s.v += clamp(e.movementY || e.movementX, -14, 14) * 0.5;
      if (now - s.played > 160) { s.played = now; tone(SCALE[i % 9], 0.16, 1.3); }
    });
  };

  /** Left to right, then right to left, so the thread snakes down the board. */
  private order() {
    const out: [Card, number][] = [];
    for (let i = 0; i < this.cards.length; i += this.cols) {
      const row = this.cards.slice(i, i + this.cols);
      const n = i / this.cols;
      out.push(...(n % 2 ? row.reverse() : row).map((c): [Card, number] => [c, n]));
    }
    return out;
  }

  private frame(t: number, dt: number, v: number) {
    const sy = scrollY;
    const vh = innerHeight;
    // On short screens the hero is taller than the window and scrolls like a normal page.
    const vw = document.documentElement.clientWidth;
    const phone = vw < 761;
    const full = phone ? 900 : 700; // same numbers as .hero in styles.css
    const short = vh < (phone ? 800 : 700);
    const tall = short ? full : vh;
    const spread = phone || vw > 1000 ? 1 : 1.16;
    if (this.grid.getBoundingClientRect().bottom < -200) return;
    this.px += (pointer.x / vw - 0.5 - this.px) * 0.07;
    this.py += (pointer.y / vh - 0.5 - this.py) * 0.07;
    const still = calm();
    const spots = phone ? PHONE : WIDE;

    this.cards.forEach((c, k) => {
      c.vx += (-150 * c.ox - 17 * c.vx) * dt; c.ox += c.vx * dt;
      c.vy += (-150 * c.oy - 17 * c.vy) * dt; c.oy += c.vy * dt;
      c.vr += (-130 * c.or - 11 * c.vr) * dt; c.or += c.vr * dt;
      let X = c.ox, Y = c.oy, Z = c.tilt + c.or, size = 1, ry = 0, rx = 0, q = 1;
      if (!still) {
        // a breeze crosses the board every few seconds
        const g = (t - this.gust) / 1000 - (c.x / vw) * 0.75 - k * 0.02;
        if (g > 0 && g < 1.1) {
          const e = Math.sin((g / 1.1) * Math.PI);
          rx -= e * (20 + (k % 3) * 9);
          Z += Math.sin(g * 17) * e * 2.6;
        }
        if (k < 8) {
          const col = k % this.cols;
          const s = spots[k];
          q = clamp((sy - col * 10) / Math.max(vh * 0.42, c.y - vh * 0.78 + col * 34));
          const e = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
          const u = 1 - e;
          const arc = Math.sin(Math.PI * e);
          const fx = Math.sin(t / 1400 + k * 1.7) * 9 - this.px * 60 * s[2];
          const fy = Math.cos(t / 1700 + k * 2.1) * 11 - this.py * 44 * s[2];
          X += ((0.5 + (s[0] - 0.5) * spread + (phone && short && !k ? 0.06 : 0)) * vw - c.x - c.w / 2 + fx) * u;
          Y += (s[1] * tall + (short ? 0 : sy) - c.y - c.h / 2 + fy + (1 - s[2]) * (c.h / 2 - 14)) * u - arc * 46;
          Z = mix(s[3] + Math.sin(t / 1900 + k) * 2.5, Z, e) + arc * (k % 2 ? 26 : -26);
          size = mix(s[2], 1, e) + arc * 0.13;
          ry = u * (this.px * 46 + (k % 2 ? 14 : -14)) + arc * (k % 2 ? 60 : -60);
          rx += u * -this.py * 30;
        }
      }
      c.sx = X; c.sy = Y;
      c.el.style.transform = `translate3d(${X.toFixed(1)}px,${Y.toFixed(1)}px,0) perspective(900px) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) rotate(${Z.toFixed(2)}deg) scale(${size.toFixed(3)})`;
      c.el.style.zIndex = q < 1 ? String(4 + k) : "2";
      const ok = q >= 1 && Math.abs(c.ox) + Math.abs(c.oy) < 5;
      if (ok !== c.pinned) {
        this.pin(c, ok);
        if (ok && !still) {
          c.vr += (k % 2 ? 1 : -1) * 46;
          if (t - this.born > 1500) tone(SCALE[k % 9], 0.11);
          if (k < 4) hop(k % 2 ? "#c2" : "#c1");
        }
      }
    });

    if (t - this.gust > 6200 && !still) {
      this.gust = t + Math.random() * 1800;
      this.threads.forEach((s, i) => setTimeout(() => { s.v += 90; }, (i % this.cols) * 190));
      hiss(0.9, 500, 0.05);
    }

    const order = this.order();
    this.threads.forEach((s, i) => {
      const [a, ra] = order[i];
      const [b, rb] = order[i + 1];
      const on = a.pinned && b.pinned;
      const prev = i ? this.threads[i - 1].d : 1;
      s.d = still ? 1 : !on ? 0 : prev > 0.55 ? Math.min(1, s.d + dt * 3.4) : s.d;
      if (!still) {
        s.v += (-210 * s.o - 5.5 * s.v) * dt + clamp(v, -50, 50) * (0.5 + (i % 3) * 0.25);
        s.o = clamp(s.o + s.v * dt * 1.4, -34, 34);
      }
      const x1 = a.lx + a.w / 2 + a.ox, y1 = a.ly + 18 + a.oy;
      const x2 = b.lx + b.w / 2 + b.ox, y2 = b.ly + 18 + b.oy;
      const same = ra === rb; // threads down to the next row go behind the notes
      const cx = (x1 + x2) / 2 + (same ? 0 : s.o + 22);
      const sag = same ? 12 + Math.abs(x2 - x1) * 0.05 : 16;
      const cy = (y1 + y2) / 2 + sag + s.o;
      s.mx = cx; s.my = cy - sag / 2;
      const draw = (p: SVGPathElement, use: boolean) => {
        p.style.opacity = use && s.d ? "1" : "0";
        if (!use) return;
        p.setAttribute("d", `M${x1} ${y1}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2} ${y2}`);
        p.style.strokeDasharray = s.d >= 1 ? "none" : `${s.d} 2`;
      };
      draw(this.front.children[i] as SVGPathElement, same);
      draw(this.back.children[i] as SVGPathElement, !same);
    });
  }
}
