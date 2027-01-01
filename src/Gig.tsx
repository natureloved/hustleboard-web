// Opening a gig: the note lifts off the board, turns over, and its strip
// tears off into a slip with the WhatsApp link and the handshake code.
import { useEffect, useRef, useState } from "react";
import type { Listing } from "./api";
import { Doodle } from "./doodles";
import { buzz, calm, play, stopAll, wait } from "./motion";
import { jobsDone, Knots, naira, tint } from "./NoteFace";
import { ConfirmCode, say, Stars, useModal, useOnce, type GigActions, type HandshakeCode } from "./parts";
import { TearStrip } from "./TearStrip";

const REASONS = ["Scam or fraud", "Asked for payment, then vanished", "Fake price", "Did not show up", "Harassment", "Other"];

function CodeReels({ code }: { code: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!code) return;
    box.current?.querySelectorAll("em").forEach((e, i) => {
      const step = (e.firstElementChild as HTMLElement).offsetHeight;
      play(e, [{ transform: "none" }, { transform: `translateY(${-13 * step}px)` }],
        { duration: 1000 + i * 260, delay: 250, easing: "cubic-bezier(.15,.85,.25,1.04)" }).then(() => buzz(8));
    });
  }, [code]);
  return (
    <div className="cd" ref={box} role="img" aria-label={code ? `Code ${code.split("").join(" ")}` : "Getting your code"}>
      {(code || "····").split("").map((d, i) => (
        <span key={`${i}${code}`}>
          {code
            ? <em>{Array.from({ length: 14 }, (_, n) => <u key={n}>{n === 13 ? d : (n * 7 + Number(d)) % 10}</u>)}</em>
            : <b style={{ animationDelay: `${i * 0.14}s` }}>{d}</b>}
        </span>
      ))}
    </div>
  );
}

interface GigProps {
  listing: Listing;
  fair: string;
  mine: boolean;
  admin: boolean;
  actions: GigActions;
  onSealed: (l: Listing, code: string) => void;
  onClose: () => void;
}

export function GigDialog({ listing: l, fair, mine, admin, actions, onSealed, onClose }: GigProps) {
  const dialog = useModal();
  const scrim = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const slip = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const [step, setStep] = useState<"turning" | "note" | "slip">("turning");
  const [url, setUrl] = useState("");
  const [hs, setHs] = useState<HandshakeCode | null>(null);
  const [note, setNote] = useState("");
  const [chatting, setChatting] = useState(true);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const card = () => document.getElementById(`gig-${l.id}`);
  /** Where the note sits on the board, as a transform of the open sheet. */
  const fromBoard = () => {
    const r = card()?.getBoundingClientRect();
    const s = sheet.current!;
    if (!r || r.bottom < -200 || r.top > innerHeight + 200) return "translateY(100vh) scale(.5)";
    const x = r.left + r.width / 2 - innerWidth / 2;
    const y = r.top + r.height / 2 - (s.offsetTop + s.offsetHeight / 2);
    return `translate(${x}px,${y}px) scale(${r.width / s.offsetWidth})`;
  };
  const show = (on: boolean) => { const c = card(); if (c) c.style.visibility = on ? "" : "hidden"; };
  useEffect(() => () => show(true), []); // eslint-disable-line react-hooks/exhaustive-deps

  useOnce(() => {
    const from = fromBoard();
    show(false);
    void play(scrim.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
    play(sheet.current, [
      { transform: `${from} rotateY(0deg)` },
      { transform: "translateY(-30px) rotateY(110deg) rotate(3deg) scale(1.04)", offset: 0.55 },
      { transform: "rotateY(180deg)" },
    ], { duration: 820, easing: "cubic-bezier(.3,.1,.2,1)" }).then(() => {
      if (closing.current) return;
      setStep("note");
      requestAnimationFrame(() => stopAll(sheet.current));
    });
  });

  const close = async () => {
    if (closing.current) return;
    closing.current = true;
    void play(scrim.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 430 });
    if (step === "slip") {
      await play(slip.current, [{ transform: "none" }, { transform: "translateY(110dvh) rotate(-12deg)" }], { duration: 380, easing: "cubic-bezier(.6,0,.9,.4)" });
    } else if (!calm()) {
      setStep("turning");
      await play(sheet.current, [{ transform: "rotateY(180deg)" }, { transform: `${fromBoard()} rotateY(0deg)` }], { duration: 520, easing: "cubic-bezier(.5,0,.2,1)" });
    }
    onClose();
  };

  const loadSlip = async (chat: boolean) => {
    setNote("");
    try {
      if (chat) setUrl(await actions.contact(l));
    } catch {
      setNote("Could not reach the seller right now. Check your network and try again.");
      return;
    }
    try { setHs(await actions.code(l)); } catch (err) { setNote(say(err, "Could not get your handshake code. Tap Job done on the note later to get it.")); }
  };
  const openSlip = async (chat: boolean) => {
    setChatting(chat);
    void loadSlip(chat);
    await wait(chat ? 380 : 0);
    void play(sheet.current, [{ transform: "none" }, { transform: "translateY(-120vh) rotate(-14deg)" }], { duration: 620, easing: "cubic-bezier(.6,0,.8,.4)" });
    await wait(220);
    if (closing.current) return;
    setStep("slip");
  };
  useEffect(() => {
    if (step !== "slip") return;
    void play(slip.current, [
      { transform: "translateY(110dvh) rotate(18deg)" },
      { transform: "translateY(-14px) rotate(-3deg)", offset: 0.7 },
      { transform: "none" },
    ], { duration: 800 });
    slip.current?.focus();
  }, [step]);

  const check = async () => {
    if (!hs) return;
    setBusy(true);
    setNote("");
    try {
      const status = await actions.check(hs.code);
      if (status === "confirmed") return onSealed(l, hs.code);
      setHs({ ...hs, status });
      if (status === "pending") {
        setNote(`Not yet. ${l.seller} has to type this code on their gig first.`);
        void play(slip.current, [0, -9, 8, -5, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 340, easing: "linear" });
      }
    } catch { setNote("Could not check that code. Try again in a moment."); }
    setBusy(false);
  };

  const sendReport = async () => {
    setBusy(true);
    setNote("");
    try { await actions.report(l, reason.trim()); setReporting(false); setReason(""); } catch (err) { setNote(say(err, "Could not send that report.")); }
    setBusy(false);
  };

  const who = [l.department, l.level && `${l.level} level`, l.location].filter(Boolean).join(" · ");
  return (
    <dialog id="gig" ref={dialog} aria-label={l.title} onCancel={(e) => { e.preventDefault(); void close(); }}>
      <div className="sc" ref={scrim} onClick={close} />
      <div className={`fx${step === "turning" ? "" : " ok"}`} ref={sheet} data-k={l.category} hidden={step === "slip"} style={tint(l.category)}>
        <div className="f"><div className="big">{l.title}</div><Doodle title={l.title} category={l.category} /></div>
        <div className="k">
          <button className="x" aria-label="Close" onClick={close}>×</button>
          <div className="kb">
            <small>{l.category}</small>
            <h2 className="big">{l.title}</h2>
            <div className="pr">{naira(l.price)}</div>
            {fair && <p className="fr">{fair}</p>}
            <p>{l.description}</p>
            <p>
              <b>{l.seller}</b>{who && ` · ${who}`}
              {l.identityVerified && <b className="ok"> ✓ Identity checked</b>}
            </p>
            {(l.rating !== null || l.interest > 0) && (
              <p className="fr">
                {l.rating !== null && `★ ${l.rating} from ${l.reviewCount} verified review${l.reviewCount === 1 ? "" : "s"}`}
                {l.rating !== null && l.interest > 0 && " · "}
                {l.interest > 0 && `${l.interest} asked`}
              </p>
            )}
            {l.reviews.slice(0, 3).map((r, i) => <blockquote key={i}><Stars n={r.rating} /> {r.text}</blockquote>)}
            {mine && (
              <div className="own">
                <b>Your gig</b>
                <ConfirmCode onConfirm={(c) => actions.confirm(l, c)} />
                <div className="lk">
                  <button onClick={() => actions.edit(l)}>Edit</button>
                  <button onClick={() => actions.copyEditLink(l)}>Copy edit link</button>
                  <button className="bad" onClick={() => void actions.remove(l)}>Delete</button>
                </div>
              </div>
            )}
            <Doodle title={l.title} category={l.category} />
            <Knots n={l.completedJobs} />
            <div className="lk">
              <button onClick={() => actions.share(l)}>Share</button>
              <button onClick={() => actions.flyer(l)}>Status flyer</button>
              <button onClick={() => void openSlip(false)}>Job done</button>
              <button aria-expanded={reporting} onClick={() => setReporting(!reporting)}>Report</button>
              {admin && !mine && <button className="bad" onClick={() => void actions.remove(l)}>Remove (admin)</button>}
            </div>
            {reporting && (
              <div className="own">
                <b>What did {l.seller} do?</b>
                <div className="rs">
                  {REASONS.map((r) => <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}
                </div>
                <textarea rows={2} maxLength={300} aria-label="What happened" placeholder="Write what happened. The admin reads this." value={reason} onChange={(e) => setReason(e.target.value)} />
                <button className="b" disabled={busy || reason.trim().length < 3} onClick={sendReport}>{busy ? "Sending..." : "Send report"}</button>
                {note && <p className="bad" role="alert">{note}</p>}
              </div>
            )}
          </div>
          {step !== "turning" && <TearStrip label="Chat on WhatsApp" hint="Swipe to tear" onTorn={() => void openSlip(true)} />}
        </div>
      </div>

      {step === "slip" && (
        <div className="slip" ref={slip} tabIndex={-1}>
          <h2>{chatting ? "You've got the slip" : "Job done?"}</h2>
          <p>{l.title}, {naira(l.price)}, with {l.seller}</p>
          {hs?.status === "reviewed" ? (
            <p>You've already reviewed this job. Thanks for keeping the board honest.</p>
          ) : hs?.status === "confirmed" ? (
            <button className="b s" onClick={() => onSealed(l, hs.code)}>{l.seller} confirmed it. Shake on it</button>
          ) : (
            <>
              <p><b>Your handshake code</b></p>
              <CodeReels code={hs?.code ?? ""} />
              <p className="sm">Give it to {l.seller} only when the job is done. It's saved in this browser.</p>
              {chatting && <p className="sf">Meet in a public place on campus. Pay after delivery where possible.</p>}
              {url && <a className="b" href={url} target="_blank" rel="noreferrer">Open WhatsApp</a>}
              {chatting && !url && note && <button className="b" onClick={() => void loadSlip(true)}>Try again</button>}
              {hs && <button className={chatting ? "t" : "b s"} disabled={busy} onClick={check}>{l.seller} has entered my code</button>}
            </>
          )}
          {note && <p className="bad" role="alert">{note}</p>}
          <button className="t" onClick={close}>Back to the board</button>
          <p className="sr" aria-live="polite">{l.completedJobs > 0 ? jobsDone(l.completedJobs) : ""}</p>
        </div>
      )}
    </dialog>
  );
}
