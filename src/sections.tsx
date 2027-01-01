// The parts of the page that move with the scroll.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GigRequest } from "./api";
import { Creature, Half } from "./Creature";
import { LOGO_WIDTH, WORD_1, WORD_2 } from "./Logo";
import { buzz, calm, clamp, hiss, hop, LOCK, mix, onFrame, play, stopAll } from "./motion";
import { naira, PAPER } from "./NoteFace";

// ---------- headline ----------
// The strip on the headline and the talk between the two halves change together.
const LINES = [
  ["braid it", "Hair & Beauty", "Who fit braid my hair?", "I dey."],
  ["design it", "Design", "I need logo, sharp sharp.", "Send the brief."],
  ["fix it", "Repairs", "My screen don crack.", "Bring am."],
  ["tutor it", "Tutoring", "Physics dey stress me.", "We go solve am."],
  ["print it", "Typing & Printing", "Submission na tomorrow!", "Send the file."],
  ["shoot it", "Photography", "Who go snap my birthday?", "Say cheese."],
  ["bake it", "Food", "Who fit bake cake?", "Which flavour?"],
];
const TILTS = [-3, 2, -1.5, 3.2, -2.4, 1, -2];

export function Hero({ live, children }: { live: boolean; children: ReactNode }) {
  const title = useRef<HTMLHeadingElement>(null);
  const strips = useRef<HTMLSpanElement>(null);
  const [paused, setPaused] = useState(calm);
  const stop = useRef(paused);
  stop.current = paused;

  useEffect(() => {
    const box = strips.current!;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    let n = 0;
    const speak = (id: string, text: string) => {
      const b = document.getElementById(id);
      if (!b) return;
      b.textContent = text;
      b.style.opacity = "";
      void play(b, [{ transform: "scale(.2) translateY(50px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, easing: LOCK });
    };
    const slap = () => {
      const i = n++ % LINES.length;
      const [verb, category, asks, answers] = LINES[i];
      const b = document.createElement("b");
      b.textContent = verb;
      b.style.setProperty("--c", PAPER[category]);
      b.style.setProperty("--r", `${TILTS[i]}deg`);
      box.append(b);
      while (box.children.length > 3) box.firstChild!.remove();
      void play(b, [
        { transform: "translate(30px,-90px) rotate(16deg) scale(1.7)", opacity: 0 },
        { transform: "translate(0,3px) scale(.96)", opacity: 1, offset: 0.55 },
        { transform: "none", opacity: 1 },
      ], { duration: 460, easing: "cubic-bezier(.5,0,.3,1)" });
      if (n > 1) hiss(0.07, 900, 0.3);
      speak("b2", asks);
      hop("#c2");
      const answer = document.getElementById("b1");
      if (answer) { stopAll(answer); answer.style.opacity = "0"; }
      timers.add(setTimeout(() => { speak("b1", answers); hop("#c1"); }, calm() ? 0 : 900));
    };
    slap();
    const every = setInterval(() => {
      if (!stop.current && scrollY < innerHeight * 0.7 && !document.hidden && !document.querySelector("dialog[open], #torch")) slap();
    }, 3000);
    return () => {
      clearInterval(every);
      timers.forEach(clearTimeout);
      box.replaceChildren();
    };
  }, [live]);

  // The headline steps back while the board slides over it.
  useEffect(() => onFrame(() => {
    if (calm() || !title.current || scrollY > innerHeight * 1.2) return;
    const q = scrollY / innerHeight;
    title.current.style.transform = `translateY(${q * -60}px) scale(${1 - q * 0.16}) rotate(${q * -2.5}deg)`;
  }), []);

  return (
    <header className="hero">
      <h1 ref={title} aria-label="Find a student who can do it">
        <span aria-hidden="true">Find a <br className="m" />student <br className="k" />who <br className="m" />can <span className="vs" ref={strips} /></span>
      </h1>
      <p>Find who can do it, chat on WhatsApp, and agree directly. No commission.</p>
      <div className="row">{children}</div>
      {!calm() && <button className="pz" onClick={() => setPaused(!paused)}>{paused ? "Play the headline" : "Pause the headline"}</button>}
    </header>
  );
}

/** The seller and the buyer standing on the edge of the board. */
export function Duo() {
  return (
    <div className="duo" aria-hidden="true">
      <div className="ch" id="c1"><span className="bub" id="b1" /><Creature viewBox="12 10 68 100"><Half kind={0} /></Creature></div>
      <div className="ch" id="c2"><span className="bub rt" id="b2" /><Creature viewBox="40 10 68 100"><Half kind={1} /></Creature></div>
    </div>
  );
}

// ---------- I need: requests on a clothesline ----------
export function timeLeft(deadline: string) {
  const ms = new Date(deadline).getTime() - Date.now();
  if (ms <= 0) return "Time is up";
  const hours = Math.floor(ms / 3600_000);
  if (hours < 1) return `${Math.max(1, Math.floor(ms / 60_000))} min left`;
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} left`;
  return `${Math.floor(hours / 24)} days left`;
}

export function Needs({ requests, mine, busyId, onContact, onRemove, onAdd }: {
  requests: GigRequest[]; mine: (id: string) => boolean; busyId: string;
  onContact: (r: GigRequest) => void; onRemove: (r: GigRequest) => void; onAdd: () => void;
}) {
  const section = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const rope = useRef<SVGSVGElement>(null);
  const keys = requests.map((r) => r.id).join();

  useEffect(() => {
    const ul = list.current!;
    const items = [...ul.querySelectorAll("li")].map((el, i) => ({ el, a: i ? 0 : 14, v: 0 }));
    const draw = () => {
      const o = innerWidth / 2;
      const w = ul.offsetWidth + innerWidth;
      rope.current!.style.width = `${w}px`;
      const pts = [0, ...items.map((l) => l.el.offsetLeft + l.el.offsetWidth / 2 + o), w];
      let d = "M0 10";
      for (let i = 1; i < pts.length; i++) {
        const y0 = i === 1 ? 10 : 38;
        const y1 = i === pts.length - 1 ? 10 : 38;
        d += `Q${(pts[i - 1] + pts[i]) / 2} ${(y0 + y1) / 2 - (i > 1 && i < pts.length - 1 ? 12 : -10)} ${pts[i]} ${y1}`;
      }
      rope.current!.firstElementChild!.setAttribute("d", d);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(ul);
    let x = scroller.current!.scrollLeft;
    const stop = onFrame((_, dt, v) => {
      const now = scroller.current!.scrollLeft;
      const dx = now - x;
      x = now;
      const r = section.current!.getBoundingClientRect();
      if (calm() || r.top > innerHeight || r.bottom < 0) return;
      items.forEach((l, i) => {
        l.v += (-60 * l.a - 3.2 * l.v) * dt + clamp(dx, -34, 34) * (1.1 + (i % 3) * 0.35) + clamp(v, -40, 40) * (i % 2 ? 0.5 : -0.5);
        l.a = clamp(l.a + l.v * dt, -19, 19);
        l.el.style.transform = `rotate(${l.a.toFixed(2)}deg)`;
      });
    });
    return () => { stop(); ro.disconnect(); };
  }, [keys]);

  return (
    <section id="need" ref={section}>
      <div className="w hd">
        <h2>Somebody needs<br />you today</h2>
        <div><p>Buyers hang up what they need, with a budget and a deadline. Swipe the line.</p><button className="b" onClick={onAdd}>Hang what you need</button></div>
      </div>
      <div className="ln" ref={scroller} tabIndex={0} role="region" aria-label="Requests">
        <div className="track">
        <svg ref={rope} className="rope" aria-hidden="true"><path className="th" /></svg>
        <ul ref={list}>
          {requests.map((r) => {
            const urgent = new Date(r.deadline).getTime() - Date.now() < 24 * 3600_000;
            return (
              <li key={r.id}>
                <div>
                  <span className={urgent ? "u" : ""}><b>{timeLeft(r.deadline)}</b></span>
                  <span className="big">{r.title}</span>
                  <span>{r.buyer} can pay <b>{naira(r.budget)}</b></span>
                  {r.responses > 0 && <span className="sm">{r.responses} responded</span>}
                  <span className="row">
                    <button className="b" disabled={busyId === r.id} onClick={() => onContact(r)}>{busyId === r.id ? "Opening..." : "I can do it"}</button>
                    {mine(r.id) && <button className="t" onClick={() => onRemove(r)}>Take it down</button>}
                  </span>
                </div>
              </li>
            );
          })}
          <li key="add" className="blank">
            <div>
              <span className="big">{requests.length ? "Need something too?" : "Nobody has hung anything yet"}</span>
              <span>Braids, a repair, a tutor? Hang it here and sellers come to you.</span>
              <button className="b" onClick={onAdd}>Hang it here</button>
            </div>
          </li>
        </ul>
        </div>
      </div>
    </section>
  );
}

// ---------- how it works: the halves meet, talk and lock ----------
const TALK = [["I fix phones o.", "My screen don crack."], ["Bring am by 4.", "I dey come."], ["E don set!", "Correct!"]];
const STEPS = [
  ["Pin it or find it", "Sellers pin a gig with a price in naira. Buyers look around without an account."],
  ["Tear and chat", "Swipe the strip off a note. You get the seller's WhatsApp and your own 4-digit code."],
  ["Shake on it", "Meet in public and pay after delivery where possible. Hand over the code, and the job counts."],
];

export function How() {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const a = useRef<SVGGElement>(null);
  const b = useRef<SVGGElement>(null);
  const says = [useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)];
  const [step, setStep] = useState(0);
  const [locked, setLocked] = useState(false);
  const [flat] = useState(() => calm() || innerHeight < 480); // phones held sideways get the plain version

  useEffect(() => {
    if (flat) return;
    let shown = -1, at = 0, lock = false;
    return onFrame(() => {
      const h = section.current!.getBoundingClientRect();
      if (h.top > innerHeight || h.bottom < 0) return;
      const q = clamp(-h.top / (h.height - innerHeight));
      const gap = q < 0.34 ? mix(46, 36, q / 0.34) : q < 0.67 ? mix(36, 17, (q - 0.34) / 0.33) : mix(17, 0, clamp((q - 0.67) / 0.16));
      a.current!.setAttribute("transform", `translate(0 ${-gap})`);
      b.current!.setAttribute("transform", `translate(0 ${gap})`);
      svg.current!.style.rotate = `${mix(-16, 0, clamp(q / 0.83))}deg`;
      const k = q < 0.33 ? 0 : q < 0.66 ? 1 : 2;
      if (k !== at) { at = k; setStep(k); }
      if (q > 0.83 !== lock) { lock = q > 0.83; setLocked(lock); if (lock) buzz(20); }
      const line = h.top > innerHeight * 0.45 ? -1 : k === 2 && q < 0.84 ? -2 : k;
      if (line !== shown) {
        shown = line;
        says.forEach((s, i) => {
          s.current!.classList.remove("in");
          if (line >= 0) setTimeout(() => {
            if (shown !== line || !s.current) return;
            s.current.textContent = TALK[line][i];
            s.current.classList.add("in");
          }, i ? 250 : 900);
        });
      }
      const box = stage.current!.getBoundingClientRect();
      [a, b].forEach((g, i) => {
        const e = g.current!.querySelectorAll(".o")[i].getBoundingClientRect();
        const s = says[i].current!;
        s.style.left = `${clamp(i ? e.right - s.offsetWidth + 30 : e.left - 30, 12, box.width - s.offsetWidth - 12)}px`;
        s.style.top = `${Math.max(70, e.top - box.top - s.offsetHeight - e.height * 0.5 - 16)}px`;
      });
    });
    // refs are stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flat]);

  return (
    <section id="how" ref={section} className={flat ? "flat" : ""}>
      <div className={`st${locked ? " lk" : ""}`} ref={stage}>
        <div className="fl" />
        <Creature svgRef={svg} happy={locked || flat}><Half kind={0} ref={a} /><Half kind={1} ref={b} /></Creature>
        {!flat && says.map((ref, i) => <span key={i} ref={ref} className={`bub hb${i ? " rt" : ""}`} aria-hidden="true" />)}
        <div className="sp">
          <h2 className="sr">How it works</h2>
          {STEPS.map(([title, text], i) => (
            <article key={title} className={i === step ? "a" : i < step ? "z" : ""}><h3>{title}</h3><p>{text}</p></article>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------- footer: pluck the string, and the logo closes ----------
export function Foot({ onPost, children }: { onPost: () => void; children?: ReactNode }) {
  const string = useRef<SVGSVGElement>(null);
  const logo = useRef<SVGSVGElement>(null);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    const s = string.current!;
    const p = s.firstElementChild!;
    let y = 0, v = 0, x = 500, held = false, running: (() => void) | null = null;
    const run = () => {
      running ??= onFrame((_, dt) => {
        if (!held) { v += (-900 * y - 4 * v) * dt; y += v * dt; }
        p.setAttribute("d", `M0 85Q${x} ${85 + y * 2} 1000 85`);
        if (!held && Math.abs(y) + Math.abs(v) < 0.4) { p.setAttribute("d", "M0 85Q500 85 1000 85"); running?.(); running = null; }
      });
    };
    const move = (e: PointerEvent) => {
      const r = s.getBoundingClientRect();
      x = clamp(((e.clientX - r.left) / r.width) * 1000, 60, 940);
      const d = e.clientY - r.top - r.height / 2;
      if (held) y = clamp(d, -70, 70);
      else if (Math.abs(d) < 16 && !running && !calm()) { y = clamp(d * 2, -30, 30) || 20; run(); }
    };
    const down = (e: PointerEvent) => { held = true; s.setPointerCapture(e.pointerId); move(e); run(); };
    const up = () => { held = false; buzz(12); };
    s.addEventListener("pointerdown", down);
    s.addEventListener("pointermove", move);
    s.addEventListener("pointerup", up);
    s.addEventListener("pointercancel", up);
    return () => {
      running?.();
      s.removeEventListener("pointerdown", down);
      s.removeEventListener("pointermove", move);
      s.removeEventListener("pointerup", up);
      s.removeEventListener("pointercancel", up);
    };
  }, []);

  useEffect(() => {
    if (calm()) { setClosed(true); return; }
    let was = false;
    return onFrame(() => {
      const r = logo.current!.getBoundingClientRect();
      if (r.top > innerHeight) return;
      const g = (1 - clamp((innerHeight - r.top) / Math.min(innerHeight * 0.5, r.height + 150))) * 90;
      [-g, g, -g * 0.5, g * 0.5].forEach((y, i) => logo.current!.children[i].setAttribute("transform", `translate(0 ${y.toFixed(1)})`));
      if (g < 1 !== was) { was = g < 1; setClosed(was); }
    });
  }, []);

  return (
    <footer id="foot">
      <div className="w">
        <svg id="string" ref={string} viewBox="0 0 1000 170" preserveAspectRatio="none" aria-hidden="true">
          <path className="th" vectorEffect="non-scaling-stroke" d="M0 85Q500 85 1000 85" />
        </svg>
        <Creature className="wm" viewBox={`12 10 ${LOGO_WIDTH} 100`} svgRef={logo} happy={closed}>
          <Half kind={0} /><Half kind={1} />
          <path className="se" d={WORD_1} /><path className="bu" d={WORD_2} />
        </Creature>
        <div className="hd">
          <p>Meet in a public place on campus. Pay after delivery where possible. HustleBoard never holds your money, and numbers stay hidden until you tear a strip.</p>
          <button className="b" onClick={onPost}>Post your gig</button>
        </div>
        <p className="base">© {new Date().getFullYear()} HustleBoard. Made for Ajayi Crowther University students.</p>
        {children}
      </div>
    </footer>
  );
}

/** One half hanging alone on the thread. */
export function Lonely() {
  return (
    <Creature className="lone" viewBox="0 0 120 150">
      <path className="th" d="M96 0V42" />
      <g transform="translate(0 34)"><Half kind={1} /></g>
    </Creature>
  );
}
