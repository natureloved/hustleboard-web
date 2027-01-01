// The light. The site opens in the dark while the free server wakes up, and
// goes dark again if the board cannot be reached: then your finger is a torch.
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Creature, Half } from "./Creature";
import { buzz, calm, chord, lookAt, play, pointer, stopAll, thud, tone, wait } from "./motion";

/** The shout when power returns. `dark(true/false)` lets the caller flicker its own lights. */
export async function upNepa(dark: (off: boolean) => void = () => {}) {
  if (calm()) return dark(false);
  // Two flickers only, well under three flashes a second.
  dark(true); await wait(120); dark(false); await wait(70); dark(true); await wait(430); dark(false);
  thud(); chord([0, 2, 4, 7], 70); buzz([30, 40, 60]);
  const shout = document.createElement("div");
  shout.id = "upnepa";
  shout.setAttribute("aria-hidden", "true");
  shout.innerHTML = "UP<br>NEPA!";
  document.body.append(shout);
  void (async () => {
    await play(shout, [
      { transform: "scale(2.6) rotate(-16deg)", opacity: 0 },
      { transform: "scale(.94) rotate(-5deg)", opacity: 1, offset: 0.5 },
      { transform: "rotate(-6deg)", opacity: 1 },
    ], { duration: 380 });
    await wait(620);
    await play(shout, [{ transform: "rotate(-6deg)" }, { transform: "translateY(60vh) rotate(20deg)" }],
      { duration: 420, easing: "cubic-bezier(.6,0,.9,.4)" });
    shout.remove();
  })();
}

export interface CurtainHandle { cover: (whileCovered: () => void) => Promise<void> }

const SLAM = "cubic-bezier(.7,0,1,.5)";
const PART = "cubic-bezier(.8,0,.2,1)";
const SEEN = "hb-opened";

export function Curtain({ ready, failed, onOpen, ref }: {
  ready: boolean; failed: boolean; onOpen: (lightCameBack: boolean) => void; ref?: Ref<CurtainHandle>;
}) {
  const [open, setOpen] = useState(calm);
  const [dark, setDark] = useState(true);
  const [words, setWords] = useState("No light yet");
  const [happy, setHappy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const a = useRef<SVGGElement>(null);
  const b = useRef<SVGGElement>(null);
  const state = useRef({ ready, failed, started: false, busy: true });
  state.current.ready = ready;
  state.current.failed = failed;

  const halves = (from: number, to: number, duration: number, easing?: string) =>
    Promise.all([a, b].map((h, i) => {
      const k = i ? 1 : -1;
      return play(h.current, [{ transform: `translateY(${from * k}px)` }, { transform: `translateY(${to * k}px)` }], { duration, easing });
    }));
  const panels = (from: string, to: string, duration: number, easing: string) =>
    Promise.all([top, bottom].map((p, i) => {
      const y = (v: string) => ({ transform: v === "0" ? "none" : `translateY(${i ? "" : "-"}${v})` });
      return play(p.current, [y(from), y(to)], { duration, easing });
    }));
  const part = async () => {
    await Promise.all([halves(0, 110, 760, PART), panels("0", "102%", 760, PART)]);
  };
  const clasp = () => {
    setHappy(true); thud(); buzz(25);
    play(box.current, [{ transform: "scale(1)" }, { transform: "scale(1.02) translateY(5px)" }, { transform: "none" }], { duration: 220, fill: "none" });
  };

  useEffect(() => {
    if (state.current.started) return;
    state.current.started = true;
    if (calm()) { state.current.busy = false; onOpen(false); return; }
    void (async () => {
      const t0 = performance.now();
      let seen = false;
      try { seen = Boolean(sessionStorage.getItem(SEEN)); sessionStorage.setItem(SEEN, "1"); } catch { /* private mode */ }
      const since = () => performance.now() - t0;
      const done = () => state.current.ready || state.current.failed;
      void halves(34, 34, 1);
      // Two pairs of eyes look for each other until the server answers. Nobody
      // is kept out for long: after 3.4 seconds the page opens anyway.
      const looks: [number, number][] = [[-2.4, 0.4], [2.4, -0.6], [0, 2.5], [2.4, 0.8]];
      const least = seen ? 0 : 1250;
      for (let i = 0; (since() < least || !done()) && since() < 3400; i++) {
        lookAt(svg.current, looks[i % 4]);
        for (let n = 0; n < 4 && (since() < least || !done()); n++) await wait(105);
      }
      const light = state.current.ready;
      if (light && (!seen || since() > 1200)) await upNepa(setDark);
      else setDark(false);
      setWords(light ? "" : "Come in, we'll shout when the light is back");
      lookAt(svg.current, [0, 1.5]);
      await wait(light ? 420 : 900);
      lookAt(svg.current, null);
      if (light) { await halves(34, 0, 230, SLAM); clasp(); await wait(seen ? 220 : 420); }
      await Promise.all([halves(light ? 0 : 34, 110, 760, PART), panels("0", "102%", 760, PART)]);
      state.current.busy = false;
      setOpen(true);
      onOpen(light);
    })();
    // The opening plays exactly once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    async cover(whileCovered) {
      if (calm() || state.current.busy) return whileCovered();
      state.current.busy = true;
      setWords(""); setDark(false); setHappy(false); setOpen(false);
      await new Promise((r) => requestAnimationFrame(r));
      await Promise.all([halves(110, 0, 420, "cubic-bezier(.6,0,.9,.4)"), panels("102%", "0", 420, "cubic-bezier(.6,0,.9,.4)")]);
      clasp();
      whileCovered();
      await wait(200);
      await part();
      setOpen(true);
      state.current.busy = false;
    },
  }));

  return (
    <div id="curtain" ref={box} className={dark ? "dk" : ""} style={open ? { display: "none" } : undefined} role="status">
      <div className="p p1" ref={top} />
      <div className="p p2" ref={bottom} />
      <Creature svgRef={svg} happy={happy}><Half kind={0} ref={a} /><Half kind={1} ref={b} /></Creature>
      <span className="m">{words}</span>
    </div>
  );
}

/** Offline: the last board you loaded is still there, under your torch. */
export function Torch({ hasGigs, trying, onRetry, onDismiss }: {
  hasGigs: boolean; trying: boolean; onRetry: () => void; onDismiss: () => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const d = el.current!;
    const move = (e: PointerEvent | TouchEvent) => {
      const p = "touches" in e ? e.touches[0] : e;
      if (!p) return;
      d.style.setProperty("--x", `${p.clientX}px`);
      d.style.setProperty("--y", `${p.clientY}px`);
    };
    if (pointer.at) { d.style.setProperty("--x", `${pointer.x}px`); d.style.setProperty("--y", `${Math.min(pointer.y, innerHeight * 0.5)}px`); }
    addEventListener("pointermove", move, { passive: true });
    addEventListener("touchmove", move, { passive: true });
    tone(300, 0.2, 0.5, "sawtooth", 40);
    play(d, [{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    return () => {
      stopAll(d);
      removeEventListener("pointermove", move);
      removeEventListener("touchmove", move);
    };
  }, []);
  return (
    <div id="torch" ref={el}>
      <div role="alert">
        <h2>Light don go</h2>
        <span>
          {hasGigs
            ? "We can't reach the server, but the last gigs you loaded are still here. Use your torch."
            : "We can't reach the server. It sleeps when nobody is around, so give it a few seconds."}
        </span>
        <div className="row">
          <button className="b s" onClick={onRetry} disabled={trying}>{trying ? "Trying..." : "Try again"}</button>
          <button className="t" onClick={onDismiss}>Carry on</button>
        </div>
      </div>
    </div>
  );
}

