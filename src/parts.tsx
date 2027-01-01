// Small pieces shared by the dialogs.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Listing } from "./api";
import { LOCK, play } from "./motion";

export const say = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);
export interface HandshakeCode { code: string; status: string }

/** What a note can do. App owns the data; the dialogs only call these. */
export interface GigActions {
  contact: (l: Listing) => Promise<string>;
  code: (l: Listing) => Promise<HandshakeCode>;
  check: (code: string) => Promise<string>;
  review: (l: Listing, code: string, rating: number, text: string) => Promise<void>;
  confirm: (l: Listing, code: string) => Promise<void>;
  report: (l: Listing, reason: string) => Promise<void>;
  share: (l: Listing) => void;
  flyer: (l: Listing) => void;
  copyEditLink: (l: Listing) => void;
  edit: (l: Listing) => void;
  remove: (l: Listing) => Promise<void>;
}

/** Opens the dialog when it mounts. Unmounting it is how it closes. */
export function useModal() {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  useEffect(() => {
    opener.current ??= document.activeElement;
    if (ref.current && !ref.current.open) ref.current.showModal();
    // Hand keyboard focus back to whatever opened this, once the note is back on the board.
    return () => void setTimeout(() => {
      const e = opener.current;
      if (e instanceof HTMLElement && e !== document.body && !document.querySelector("dialog[open]")) e.focus({ preventScroll: true });
    }, 60);
  }, []);
  return ref;
}

/** Runs once per mount, also under React's double-run in development. */
export function useOnce(fn: () => void) {
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    fn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export function Stars({ n }: { n: number }) {
  return <span className="stars" role="img" aria-label={`${n} out of 5 stars`}>{"★".repeat(n)}</span>;
}

/** The seller types the buyer's code here. */
export function ConfirmCode({ onConfirm }: { onConfirm: (code: string) => Promise<void> }) {
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const row = useRef<HTMLFormElement>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNote("");
    try {
      await onConfirm(code.trim());
      setCode("");
    } catch (err) {
      setNote(say(err, "That code did not work."));
      void play(row.current, [0, -9, 8, -5, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 340, easing: "linear", fill: "none" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="cc" ref={row} onSubmit={submit}>
      <input
        inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required autoComplete="off"
        aria-label="Buyer's 4-digit code" placeholder="Code"
        value={code} onChange={(e) => setCode(e.target.value)}
      />
      <button className="b" disabled={busy}>{busy ? "Checking..." : "Shake on it"}</button>
      {note && <p className="bad" role="alert">{note}</p>}
    </form>
  );
}

export function ReviewForm({ onSubmit }: { onSubmit: (rating: number, text: string) => Promise<void> }) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rating) return setNote("Tap a star first.");
    setBusy(true);
    setNote("");
    try { await onSubmit(rating, text); } catch (err) { setNote(say(err, "Could not post that review.")); }
    setBusy(false);
  };
  return (
    <form className="rv" onSubmit={submit}>
      <div className="st5" role="group" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n} type="button" className={n <= rating ? "on" : ""}
            aria-pressed={n === rating} aria-label={`${n} star${n === 1 ? "" : "s"}`}
            onClick={(e) => {
              setRating(n);
              void play(e.currentTarget, [{ transform: "scale(1.7) rotate(-20deg)" }, { transform: "none" }], { duration: 380, easing: LOCK, fill: "none" });
            }}
          >★</button>
        ))}
      </div>
      <textarea rows={2} maxLength={280} aria-label="Your review" placeholder="How was the work?" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="b" disabled={busy}>{busy ? "Posting..." : "Post verified review"}</button>
      {note && <p className="bad" role="alert">{note}</p>}
    </form>
  );
}

export function Toast({ kind, children, onClose }: { kind: "good" | "bad"; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In the top layer, so it also shows over an open dialog.
    try { ref.current?.showPopover?.(); } catch { /* already shown */ }
    void play(ref.current, [{ transform: "translateY(-60px) rotate(-3deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { easing: LOCK });
  }, []);
  return (
    <div ref={ref} popover="manual" className={`toast ${kind}`} role={kind === "bad" ? "alert" : "status"}>
      <span>{children}</span>
      <button aria-label="Dismiss" onClick={onClose}>×</button>
    </div>
  );
}
