// Signing in, posting a gig, and hanging a request.
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { SellerUser } from "./api";
import { Mark } from "./Logo";
import { buzz, calm, clamp, LOCK, onFrame, play, thud, wait } from "./motion";
import { naira, NoteFace, tint } from "./NoteFace";
import { say, useModal, useOnce } from "./parts";

// ---------- Google sign-in on a student pass ----------
interface GoogleId {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
}
type GoogleWindow = Window & { google?: { accounts: { id: GoogleId } } };
// OAuth client IDs are public by design; the env variable can override this default.
const CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)
  ?? "875176302682-iklfk44l67u4ae43n1f5ste3citqmb8h.apps.googleusercontent.com";

let googleScript: Promise<GoogleId> | null = null;
function loadGoogle() {
  googleScript ??= new Promise<GoogleId>((resolve, reject) => {
    const ready = () => {
      const g = (window as GoogleWindow).google;
      if (g) resolve(g.accounts.id); else reject(new Error("Google did not load"));
    };
    if ((window as GoogleWindow).google) return ready();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = ready;
    s.onerror = () => reject(new Error("Google did not load"));
    document.head.append(s);
  }).catch((err) => { googleScript = null; throw err; });
  return googleScript;
}

export function PassDialog({ reason, signIn, onDone }: {
  reason: string;
  signIn: (credential: string) => Promise<SellerUser>;
  onDone: (user: SellerUser | null) => void;
}) {
  const dialog = useModal();
  const scrim = useRef<HTMLDivElement>(null);
  const strap = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const body = useRef({ y: -innerHeight, vy: 0, a: 0.5, va: 0, b: 0, vb: 0, hold: null as number | null, leaving: false });
  const gone = useRef<() => void>(() => {});
  const [name, setName] = useState("Seller pass");
  const [note, setNote] = useState("");
  const [stamped, setStamped] = useState(false);
  const latest = useRef({ signIn, onDone });
  latest.current = { signIn, onDone };

  const leave = async (user: SellerUser | null) => {
    if (body.current.leaving) return;
    void play(scrim.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 420 });
    if (!calm()) {
      body.current.leaving = true;
      await Promise.race([new Promise<void>((r) => { gone.current = r; }), wait(700)]);
    }
    latest.current.onDone(user);
  };

  // A swinging pass: one spring for the drop, one pendulum for the strap, one for the card.
  useEffect(() => {
    void play(scrim.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
    if (calm()) return;
    return onFrame((_, h) => {
      const s = body.current;
      if (s.leaving) {
        s.vy -= 9000 * h;
        s.y += s.vy * h;
        if (s.y < -innerHeight * 1.2) gone.current();
      } else {
        s.vy += (-130 * s.y - 13 * s.vy) * h;
        s.y += s.vy * h;
      }
      if (s.hold === null) {
        s.va += (-22 * s.a - 2.8 * s.va) * h;
        s.a += s.va * h;
      } else s.va = 0;
      s.vb += (-90 * (s.b - s.a * 0.6) - 5 * s.vb) * h;
      s.b += s.vb * h;
      // Come to a full stop, so the Google button is easy to hit.
      const quiet = s.hold === null && !s.leaving && Math.abs(s.a) < 0.006 && Math.abs(s.va) < 0.03 && Math.abs(s.y) < 0.5 && Math.abs(s.b) < 0.01;
      if (quiet) { s.a = 0; s.va = 0; s.b = 0; s.vb = 0; s.y = 0; s.vy = 0; }
      if (strap.current) strap.current.style.transform = `translateY(${s.y}px) rotate(${-s.a}rad)`;
      if (card.current) card.current.style.transform = `rotate(${(s.b - s.a * 0.2) * -0.5}rad) perspective(900px) rotateY(${s.va * 16}deg)`;
    });
  }, []);

  useOnce(() => {
    loadGoogle().then((google) => {
      google.initialize({
        client_id: CLIENT_ID,
        callback: async ({ credential }) => {
          setNote("");
          try {
            const user = await latest.current.signIn(credential);
            setName("");
            for (const ch of user.name || user.email) {
              setName((n) => n + ch);
              await wait(38);
            }
            setStamped(true);
            thud(); buzz(20);
            await wait(800);
            await leave(user);
          } catch (err) {
            setNote(say(err, "Google sign-in failed. Try again."));
          }
        },
      });
      if (slot.current) {
        google.renderButton(slot.current, { theme: "filled_blue", size: "large", text: "continue_with", shape: "pill", width: 240 });
      }
    }).catch(() => setNote("Google didn't load. Check your network, then close this and try again."));
  });

  return (
    <dialog id="pass" ref={dialog} aria-label="Sign in with Google" onCancel={(e) => { e.preventDefault(); void leave(null); }}>
      <div className="sc" ref={scrim} onClick={() => void leave(null)} />
      <div className="ly" ref={strap}>
        <div className="strap" />
        <div
          className="cdx" ref={card}
          onPointerDown={(e) => {
            if ((e.target as Element).closest("button, iframe, .g")) return;
            body.current.hold = e.clientX + body.current.a * 400;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => { const s = body.current; if (s.hold !== null) s.a = clamp((s.hold - e.clientX) / 400, -0.8, 0.8); }}
          onPointerUp={() => { body.current.hold = null; }}
          onPointerCancel={() => { body.current.hold = null; }}
        >
          <div className="av"><Mark size={52} /></div>
          <h2>{name}</h2>
          <p>{reason}</p>
          {!stamped && <div className="g" ref={slot} />}
          {note && <p className="bad" role="alert">{note}</p>}
          <button className="t" onClick={() => void leave(null)}>Not now</button>
          {stamped && <span className="stp slam">Signed in</span>}
        </div>
      </div>
    </dialog>
  );
}

// ---------- posting ----------
export const EMPTY_GIG = {
  title: "", category: "Design", price: "", description: "", seller: "",
  whatsapp: "", location: "", department: "", level: "", matric: "",
};
export type GigForm = typeof EMPTY_GIG;
type Field = ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>;

export function PostDialog({ initial, editing, categories, onSubmit, onClose }: {
  initial: GigForm;
  editing: boolean;
  categories: string[];
  /** Gets where the preview note is on screen, so the real one can be thrown from there. */
  onSubmit: (form: GigForm, from: DOMRect) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useModal();
  const sheet = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState(initial);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useOnce(() => {
    void play(sheet.current, [
      { clipPath: "polygon(0 100%,100% 100%,100% 100%,0 100%)" }, { clipPath: "polygon(0 0,100% 0,100% 100%,0 100%)" },
    ], { duration: 650 });
    void play(preview.current, [{ transform: "translateY(-70vh) rotate(-30deg)" }, { transform: "none" }], { duration: 900, delay: 180 });
    [...(formRef.current?.children ?? [])].forEach((e, i) =>
      void play(e, [{ transform: "translateY(50px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 600, delay: 200 + i * 45 }));
  });

  const field = (name: keyof GigForm) => ({
    value: form[name],
    onChange: (e: Field) => {
      setForm({ ...form, [name]: e.target.value });
      void play(preview.current, [{ transform: `scale(1.03) rotate(${name === "category" ? 8 : 1.5}deg)` }, { transform: "none" }], { duration: 420, easing: LOCK });
    },
  });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNote("");
    try { await onSubmit(form, preview.current!.getBoundingClientRect()); } catch (err) { setNote(say(err, "Could not post that gig.")); setBusy(false); }
  };

  return (
    <dialog id="post" ref={dialog} aria-label={editing ? "Edit your gig" : "Post your gig"} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="sh" ref={sheet}>
        <div className="n still" ref={preview} data-k={form.category} style={tint(form.category)} aria-hidden="true">
          <NoteFace title={form.title || "Your gig title"} category={form.category} price={Number(form.price)} seller={form.seller || "Your name"} />
        </div>
        <form ref={formRef} onSubmit={submit}>
          <h2>{editing ? "Edit your note" : "Write your note"}</h2>
          <label>What do you offer?<input required maxLength={90} placeholder="Logo and flyer design" {...field("title")} /></label>
          <div className="two">
            <label>Category<select {...field("category")}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>Price in naira<input required type="number" inputMode="numeric" min={1} max={10000000} step={1} placeholder="5000" {...field("price")} /></label>
          </div>
          <label>Description<textarea required maxLength={400} rows={3} placeholder="What exactly do you do, how fast, and what should buyers know?" {...field("description")} /></label>
          <div className="two">
            <label>Your name<input required maxLength={60} placeholder="Ade" {...field("seller")} /></label>
            <label>WhatsApp number<input required type="tel" placeholder="0803 123 4567" {...field("whatsapp")} /></label>
          </div>
          <div className="two">
            <label>Location on campus<input maxLength={60} placeholder="Hostel area" {...field("location")} /></label>
            <label>Department (optional)<input maxLength={60} placeholder="Computer Science" {...field("department")} /></label>
          </div>
          <div className="two">
            <label>Level (optional)
              <select {...field("level")}>
                <option value="">Prefer not to say</option>
                {["100", "200", "300", "400", "500", "600"].map((l) => <option key={l} value={l}>{l} level</option>)}
              </select>
            </label>
            <label>Matric number (private)<input placeholder="Never shown" {...field("matric")} /></label>
          </div>
          <p className="sm">
            {editing && "Type your WhatsApp number again to save. "}Your number stays hidden until a buyer tears your strip. Your matric
            number is never shown. It only helps the admin check your student ID.
          </p>
          {note && <p className="bad" role="alert">{note}</p>}
          <div className="row">
            <button className="b s" disabled={busy}>{busy ? "Saving..." : editing ? "Save changes" : "Throw it on the board"}</button>
            <button type="button" className="t" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </div>
    </dialog>
  );
}

// ---------- hanging a request ----------
const EMPTY_NEED = { title: "", category: "Hair & Beauty", budget: "", buyer: "", whatsapp: "", hours: "48" };
export type NeedForm = typeof EMPTY_NEED;

export function NeedDialog({ categories, onSubmit, onClose }: {
  categories: string[]; onSubmit: (form: NeedForm) => Promise<void>; onClose: () => void;
}) {
  const dialog = useModal();
  const sheet = useRef<HTMLDivElement>(null);
  const hung = useRef<HTMLDivElement>(null);
  const [form, setForm] = useState(EMPTY_NEED);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useOnce(() => {
    void play(sheet.current, [{ transform: "translateY(-100%)" }, { transform: "none" }], { duration: 650 });
    void play(hung.current, [{ transform: "rotate(40deg)" }, { transform: "rotate(-18deg)" }, { transform: "rotate(9deg)" }, { transform: "rotate(-4deg)" }, { transform: "none" }], { duration: 1900, delay: 250, easing: "ease-in-out" });
  });
  const field = (name: keyof NeedForm) => ({
    value: form[name],
    onChange: (e: Field) => {
      setForm({ ...form, [name]: e.target.value });
      void play(hung.current, [{ transform: "rotate(5deg)" }, { transform: "rotate(-3deg)" }, { transform: "none" }], { duration: 600, easing: "ease-in-out" });
    },
  });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNote("");
    try { await onSubmit(form); } catch (err) { setNote(say(err, "Could not hang that request.")); setBusy(false); }
  };
  return (
    <dialog id="needform" ref={dialog} aria-label="Say what you need" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="sh" ref={sheet}>
        <div className="hang" ref={hung} aria-hidden="true">
          <div><b>{form.category}</b><span className="big">{form.title || "What do you need?"}</span><span>{form.buyer || "You"} can pay <b>{naira(Number(form.budget))}</b></span></div>
        </div>
        <form onSubmit={submit}>
          <h2>Hang what you need</h2>
          <label>What do you need?<input required maxLength={90} placeholder="Braids before Friday night" {...field("title")} /></label>
          <div className="two">
            <label>Category<select {...field("category")}>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>Budget in naira<input required type="number" inputMode="numeric" min={1} max={10000000} step={1} placeholder="7000" {...field("budget")} /></label>
          </div>
          <label>Needed within
            <select {...field("hours")}><option value="6">6 hours</option><option value="24">24 hours</option><option value="48">2 days</option><option value="168">1 week</option></select>
          </label>
          <div className="two">
            <label>Your name<input required maxLength={60} placeholder="Ada" {...field("buyer")} /></label>
            <label>WhatsApp number<input required type="tel" placeholder="0803 123 4567" {...field("whatsapp")} /></label>
          </div>
          <p className="sm">Your number stays hidden until a seller taps to chat.</p>
          {note && <p className="bad" role="alert">{note}</p>}
          <div className="row">
            <button className="b" disabled={busy}>{busy ? "Hanging..." : "Hang it on the line"}</button>
            <button type="button" className="t" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
