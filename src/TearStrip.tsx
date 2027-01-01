import { useEffect, useRef } from "react";
import { buzz, calm, clamp, hiss, mix, play, tween } from "./motion";

/**
 * The chat button, as a strip of paper. Swipe it sideways and it curls and
 * tears under the finger; a tap or the Enter key tears it for you. Sideways,
 * so that a thumb scrolling down the page never gets caught on it.
 */
export function TearStrip({ label, hint, onTorn }: { label: string; hint: string; onTorn: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const slices = useRef<HTMLSpanElement>(null);
  const torn = useRef(onTorn);
  torn.current = onTorn;

  useEffect(() => {
    const b = button.current!;
    const box = slices.current!;
    const n = 18;
    let W = b.offsetWidth;
    const parts = Array.from({ length: n }, () => {
      const i = document.createElement("i");
      const t = document.createElement("b");
      const s = document.createElement("small");
      t.textContent = label;
      s.textContent = hint;
      t.append(s);
      i.append(t);
      return i;
    });
    box.replaceChildren(...parts);
    let p = 0, dir = 1, startX: number | null = null, moved = false, gone = false, tick = 0;
    const size = () => {
      W = b.offsetWidth;
      parts.forEach((e, i) => {
        e.style.left = `${(i * W) / n}px`;
        e.style.width = `${W / n + 0.6}px`;
        const t = e.firstElementChild as HTMLElement;
        t.style.left = `${(-i * W) / n}px`;
        t.style.width = `${W}px`;
      });
    };
    const draw = () => parts.forEach((e, i) => {
      const x = ((i + 0.5) * W) / n;
      const d = Math.max(0, p * W * 1.04 - (dir > 0 ? x : W - x));
      const angle = Math.atan((2 * d) / (W * 2.1));
      e.style.transform = `translate(${dir * d * 0.1}px,${(d * d) / (W * 2.1)}px) rotate(${-dir * angle}rad)`;
      e.style.setProperty("--o", String(angle * 0.5));
    });
    const off = async () => {
      if (gone) return;
      gone = true;
      buzz([15, 30, 25]);
      hiss(0.28, 2600, 0.5);
      torn.current();
      await play(box, [{ transform: "none" }, { transform: `translate(${dir * 70}px,${innerHeight * 0.7}px) rotate(${dir * 34}deg)` }],
        { duration: 620, easing: "cubic-bezier(.5,0,.9,.5)" });
    };
    const to = (target: number, ms: number, spring = false) => {
      const from = p;
      void tween(ms, (q) => {
        p = mix(from, target, spring ? 1 - Math.pow(1 - q, 3) * Math.cos(q * 9) : q * q);
        draw();
      }, () => b.isConnected).then(() => { if (target === 1) void off(); });
    };
    const down = (e: PointerEvent) => {
      if (gone) return;
      startX = e.clientX;
      moved = false;
      dir = startX - b.getBoundingClientRect().left < W * 0.6 ? 1 : -1;
      b.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (startX === null || gone) return;
      const d = (e.clientX - startX) * dir;
      if (Math.abs(d) > 6) moved = true;
      p = clamp(d / (W * 0.72));
      if (Math.floor(p * 9) !== tick) { tick = Math.floor(p * 9); buzz(4); hiss(0.06, 3000 + p * 2500, 0.3); }
      draw();
      if (p >= 1) { startX = null; void off(); }
    };
    const up = () => {
      if (startX === null || gone) return;
      startX = null;
      if (!moved) return;
      if (p > 0.55) to(1, 160); else to(0, 520, true);
    };
    const click = () => {
      if (!gone && !moved) { dir = 1; to(1, 480); }
      moved = false;
    };
    size();
    draw();
    b.addEventListener("pointerdown", down);
    b.addEventListener("pointermove", move);
    b.addEventListener("pointerup", up);
    b.addEventListener("pointercancel", up);
    b.addEventListener("click", click);
    const ro = new ResizeObserver(() => { size(); draw(); });
    ro.observe(b);
    // lift one corner once, to show that it tears
    const hintTimer = setTimeout(() => {
      if (calm()) return;
      void tween(1100, (q) => {
        if (startX !== null || gone) return;
        p = q < 1 ? Math.sin(q * Math.PI) * 0.24 : 0;
        draw();
      }, () => b.isConnected && startX === null && !gone);
    }, 350);
    return () => {
      clearTimeout(hintTimer);
      ro.disconnect();
      b.removeEventListener("pointerdown", down);
      b.removeEventListener("pointermove", move);
      b.removeEventListener("pointerup", up);
      b.removeEventListener("pointercancel", up);
      b.removeEventListener("click", click);
    };
  }, [label, hint]);

  return (
    <button className="tr" ref={button} aria-label={label}>
      <span ref={slices} aria-hidden="true" />
    </button>
  );
}
