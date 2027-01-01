// Shared motion helpers. Everything here respects "Reduce motion": calm() is
// true, waits are instant and animations jump to their last frame.

const mq = matchMedia("(prefers-reduced-motion: reduce)");
export const calm = () => mq.matches;

export const EASE = "cubic-bezier(.16,1,.3,1)";
export const LOCK = "cubic-bezier(.34,1.56,.64,1)";
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, calm() ? 0 : ms));

type PlayOptions = { duration?: number; delay?: number; easing?: string; fill?: FillMode };

/** Play one animation and resolve when it ends, or when it is cancelled. */
export function play(el: Element | null | undefined, frames: Keyframe[], o: PlayOptions = {}): Promise<unknown> {
  if (!el) return Promise.resolve();
  const a = el.animate(frames, {
    easing: EASE, fill: "both", ...o,
    duration: calm() ? 1 : o.duration ?? 500,
    delay: calm() ? 0 : o.delay ?? 0,
  });
  return a.finished.catch(() => undefined);
}

export const stopAll = (...els: (Element | null | undefined)[]) =>
  els.forEach((e) => e?.getAnimations().forEach((a) => a.cancel()));

/** Run fn with progress 0..1 until it is done or keep() says stop. */
export function tween(ms: number, fn: (q: number, elapsed: number) => void, keep: () => boolean = () => true) {
  return new Promise<void>((done) => {
    if (calm()) { fn(1, ms); return done(); }
    const t0 = performance.now();
    const step = (t: number) => {
      const q = clamp((t - t0) / ms);
      fn(q, Math.max(0, t - t0));
      if (q < 1 && keep()) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
}

export const buzz = (pattern: number | number[]) => {
  try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern); } catch { /* not supported */ }
};

/** Characters jump a little. Safe to call for something not on the page. */
export const hop = (selector: string) => {
  if (!calm()) {
    play(document.querySelector(selector), [{ translate: "0 0" }, { translate: "0 -26px" }, { translate: "0 0" }],
      { duration: 330, easing: "ease-out", fill: "none" });
  }
};

// ---------- one shared frame loop ----------
type Tick = (time: number, dt: number, scrolled: number) => void;
const ticks = new Set<Tick>();
let raf = 0;
let last = 0;
let lastY = 0;
function loop(t: number) {
  const dt = Math.min(0.034, Math.max(0, (t - last) / 1000));
  const v = scrollY - lastY;
  last = t;
  lastY = scrollY;
  ticks.forEach((fn) => fn(t, dt, v));
  raf = ticks.size ? requestAnimationFrame(loop) : 0;
}
export function onFrame(fn: Tick) {
  ticks.add(fn);
  if (!raf) {
    last = performance.now();
    lastY = scrollY;
    raf = requestAnimationFrame(loop);
  }
  return () => { ticks.delete(fn); };
}

// ---------- where the finger or mouse is ----------
export const pointer = { x: innerWidth / 2, y: innerHeight / 2, at: 0 };
addEventListener("pointermove", (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.at = performance.now();
}, { passive: true });

// ---------- eyes ----------
interface Eyes { look: [number, number] | null; ex: number; ey: number; n: number }
const eyes = new Map<SVGSVGElement, Eyes>();
let stopEyes: (() => void) | null = null;
let count = 0;

function moveEyes(t: number) {
  const idle = t - pointer.at > 2600;
  eyes.forEach((s, svg) => {
    const b = svg.getBoundingClientRect();
    if (!b.width || b.bottom < 0 || b.top > innerHeight) return;
    let ex: number, ey: number;
    if (s.look) [ex, ey] = s.look;
    else if (idle || calm()) {
      const k = calm() ? 2 : Math.floor(t / 1300 + s.n * 1.7) % 4;
      ex = [2.4, -2.2, 0, s.n % 2 ? -2.4 : 2.4][k];
      ey = [0, 0.6, 2.2, 0][k];
    } else {
      const dx = pointer.x - b.left - b.width / 2;
      const dy = pointer.y - b.top - b.height * 0.15;
      const m = Math.hypot(dx, dy) || 1;
      ex = (dx / m) * 2.6;
      ey = (dy / m) * 2.6;
    }
    s.ex = mix(s.ex, ex, 0.2);
    s.ey = mix(s.ey, ey, 0.2);
    svg.style.setProperty("--ex", s.ex.toFixed(2));
    svg.style.setProperty("--ey", s.ey.toFixed(2));
  });
}
export function addEyes(svg: SVGSVGElement) {
  eyes.set(svg, { look: null, ex: 0, ey: 0, n: count++ });
  stopEyes ??= onFrame(moveEyes);
  return () => {
    eyes.delete(svg);
    if (!eyes.size) { stopEyes?.(); stopEyes = null; }
  };
}
/** Point a character's eyes somewhere, or null to let them wander again. */
export const lookAt = (svg: SVGSVGElement | null, to: [number, number] | null) => {
  const s = svg && eyes.get(svg);
  if (s) s.look = to;
};

// ---------- sound: off until someone asks for it ----------
let ac: AudioContext | null = null;
let soundOn = false;
export const SCALE = [262, 294, 330, 392, 440, 523, 587, 659, 784];
export function setSound(on: boolean) {
  soundOn = on;
  if (!on) return;
  ac ??= new AudioContext();
  void ac.resume();
  [0, 2, 4, 7].forEach((n, i) => setTimeout(() => tone(SCALE[n]), i * 110));
}
export function tone(f: number, volume = 0.13, seconds = 0.9, type: OscillatorType = "triangle", to?: number) {
  if (!soundOn || !ac) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  const t = ac.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + seconds);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.0008, t + seconds);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + seconds);
}
export const thud = () => tone(150, 0.4, 0.16, "sine", 48);
export const chord = (notes = [0, 2, 4, 7], gap = 75) =>
  notes.forEach((n, i) => setTimeout(() => tone(SCALE[n], 0.14), i * gap));
export function hiss(seconds = 0.05, frequency = 3800, volume = 0.16) {
  if (!soundOn || !ac) return;
  const n = Math.floor(ac.sampleRate * seconds);
  const buffer = ac.createBuffer(1, n, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const source = ac.createBufferSource();
  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  gain.gain.value = volume;
  source.buffer = buffer;
  source.connect(filter).connect(gain).connect(ac.destination);
  source.start();
}
