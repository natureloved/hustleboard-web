// The campus handshake: the code crosses the thread, the thread pulls tight,
// then tap, tap, grip, snap.
import { useRef, useState } from "react";
import type { Listing } from "./api";
import { Creature, Half } from "./Creature";
import { doodleHtml } from "./doodles";
import { buzz, calm, chord, clamp, EASE, hiss, LOCK, mix, play, stopAll, thud, tone, tween, wait } from "./motion";
import { jobsDone } from "./NoteFace";
import { ReviewForm, useModal, useOnce } from "./parts";

interface SealProps {
  listing: Listing;
  code: string;
  side: "buyer" | "seller";
  jobs: number;
  onReview: (rating: number, text: string) => Promise<void>;
  onDone: () => void;
}

/** A finished cake job rains cakes, a braid job rains braids. */
function burst(box: HTMLElement, l: Listing) {
  if (calm()) return;
  for (let i = 0; i < 20; i++) {
    const e = document.createElement("div");
    e.className = "bt";
    e.innerHTML = `<svg class="dd" viewBox="0 0 120 78">${doodleHtml(l.title, l.category)}</svg>`;
    box.append(e);
    const a = (i / 20) * 6.28 + Math.random() * 0.3;
    const s = innerWidth * 0.22 + Math.random() * innerWidth * 0.3;
    const x = Math.cos(a) * s, y = Math.sin(a) * s * 0.8 - 90;
    const z = 0.45 + Math.random() * 0.6, r = Math.random() * 240 - 120;
    play(e, [
      { transform: "scale(.2)", easing: "cubic-bezier(.1,.7,.4,1)" },
      { transform: `translate(${x}px,${y}px) rotate(${r / 2}deg) scale(${z})`, offset: 0.34, easing: "cubic-bezier(.5,0,.9,.6)" },
      { transform: `translate(${x * 1.25}px,${innerHeight}px) rotate(${r}deg) scale(${z})` },
    ], { duration: 1900 + Math.random() * 900 }).then(() => e.remove());
  }
}

export function SealDialog({ listing: l, code, side, jobs, onReview, onDone }: SealProps) {
  const dialog = useModal();
  const thread = useRef<SVGPathElement>(null);
  const digits = useRef<SVGGElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const a = useRef<SVGGElement>(null);
  const b = useRef<SVGGElement>(null);
  const w1 = useRef<HTMLDivElement>(null);
  const w2 = useRef<HTMLDivElement>(null);
  const rain = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [won, setWon] = useState(false);
  const alive = () => Boolean(dialog.current?.open);

  useOnce(() => void (async () => {
    let sag = 120;
    const draw = () => thread.current?.setAttribute("d", `M26 70Q180 ${70 + sag} 334 70`);
    const at = (q: number) => [26 + 308 * q, 70 + 4 * q * (1 - q) * (sag / 2)];
    const both = (from: number, to: number, duration: number, easing = "ease-in-out") =>
      Promise.all([a, b].map((h, i) => {
        const k = i ? 1 : -1;
        if (h.current) h.current.style.opacity = "1";
        return play(h.current, [{ transform: `translateY(${from * k}px)` }, { transform: `translateY(${to * k}px)` }], { duration, easing });
      }));
    draw();
    if (!calm()) {
      const ds = [...(digits.current?.children ?? [])] as SVGGElement[];
      await tween(2050, (_, k) => {
        ds.forEach((g, i) => {
          const q = clamp((k - 250 - i * 190) / 1150);
          const e = q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
          const [x, y] = at(e);
          g.setAttribute("opacity", q > 0 && q < 1 ? "1" : "0");
          g.setAttribute("transform", `translate(${x} ${y}) rotate(${Math.sin(k / 90 + i) * 12})`);
        });
        sag = 120 + Math.sin(k / 130) * 8 * clamp(k / 500);
        draw();
      }, alive);
      let twang = false;
      await tween(550, (_, ms) => {
        const k = ms / 1000;
        sag = k < 0.18 ? mix(120, -26, k / 0.18) : -26 * Math.cos((k - 0.18) * 52) * Math.exp(-(k - 0.18) * 6);
        draw();
        if (k > 0.18 && !twang) { twang = true; buzz(18); tone(196, 0.3, 1.6); }
      }, alive);
      if (!alive()) return;
      await both(330, 34, 420, EASE);
      await wait(200);
      for (let i = 0; i < 2; i++) {
        await both(34, 11, 100, "ease-in");
        thud(); buzz(10);
        await both(11, i ? 52 : 32, i ? 230 : 150, "ease-out");
        if (!alive()) return;
      }
    }
    sag = 0;
    draw();
    const slam = { duration: 190, easing: "cubic-bezier(.7,0,1,.5)" };
    void play(w1.current, [{ transform: "translateY(-102%)" }, { transform: "none" }], slam);
    void play(w2.current, [{ transform: "translateY(102%)" }, { transform: "none" }], slam);
    await both(52, 0, 190, slam.easing);
    if (!alive()) return;
    setWon(true);
    buzz([40, 30, 20]); thud(); hiss(0.05, 5200, 0.8); chord([0, 2, 4, 7, 8], 80);
    void play(svg.current, [{ transform: "scale(1)" }, { transform: "scale(1.3) rotate(-4deg)" }, { transform: "scale(1)" }], { duration: 480, easing: LOCK });
    void play(dialog.current, [{ translate: "0 0" }, { translate: "7px -5px" }, { translate: "-6px 4px" }, { translate: "0 0" }], { duration: 240, easing: "linear", fill: "none" });
    if (rain.current) burst(rain.current, l);
    await wait(260);
    [...(end.current?.children ?? [])].forEach((e, i) => void play(e, [
      { transform: `translateY(60px) rotate(${i % 2 ? -5 : 5}deg) scale(${i ? 1 : 1.5})`, opacity: 0 },
      { transform: "none", opacity: 1 },
    ], { duration: 600, delay: i * 110, easing: LOCK }).then(() => stopAll(e)));
  })());

  return (
    <dialog id="seal" ref={dialog} className={won ? "won" : ""} aria-label="Handshake" onCancel={(e) => { e.preventDefault(); onDone(); }}>
      <div className="wi" ref={w1} />
      <div className="wi v" ref={w2} />
      <svg className="ss" viewBox="0 0 360 200" aria-hidden="true">
        <path className="th" ref={thread} />
        <circle cx="26" cy="70" r="9" /><circle cx="334" cy="70" r="9" />
        {/* The green half is always the seller. */}
        <text x="18" y="48" textAnchor="start">{side === "buyer" ? l.seller : "You"}</text>
        <text x="342" y="48" textAnchor="end">{side === "buyer" ? "You" : "Your buyer"}</text>
        <g className="dg" ref={digits}>
          {code.split("").map((n, i) => (
            <g key={i} opacity="0"><rect x="-17" y="-20" width="34" height="40" rx="6" /><text y="10">{n}</text></g>
          ))}
        </g>
      </svg>
      <div className="hh">
        <Creature svgRef={svg} happy={won}><Half kind={0} ref={a} /><Half kind={1} ref={b} /></Creature>
      </div>
      <div ref={rain} aria-hidden="true" />
      {won && (
        <div className="ed" ref={end}>
          <h2>Job done</h2>
          {side === "buyer" ? (
            <>
              <p>{l.seller} now has {jobsDone(jobs)} by handshake. How was it?</p>
              <ReviewForm onSubmit={onReview} />
              <button className="t" onClick={onDone}>Not now</button>
            </>
          ) : (
            <>
              <p>{jobsDone(jobs)} by handshake on this gig. Your buyer can review you now.</p>
              <button className="b" onClick={onDone}>See it on the board</button>
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
