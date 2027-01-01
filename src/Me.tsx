import { useRef } from "react";
import type { Listing, SellerUser } from "./api";
import { play } from "./motion";
import { Knots, NoteFace, tint } from "./NoteFace";
import { ConfirmCode, Stars, useModal, useOnce, type GigActions } from "./parts";

function Count({ n, label }: { n: number; label: string }) {
  const reel = useRef<HTMLElement>(null);
  const from = Math.max(0, n - 12); // long counts roll only the last stretch
  useOnce(() => {
    const e = reel.current!;
    // Percent of its own height: this runs before the dialog is open, so there is nothing to measure yet.
    const end = (-100 * (n - from)) / (n - from + 1);
    void play(e, [{ transform: "none" }, { transform: `translateY(${end}%)` }], { duration: 900, delay: 300 });
  });
  return (
    <div>
      <b role="img" aria-label={String(n)}>
        <em ref={reel}>{Array.from({ length: n - from + 1 }, (_, i) => <u key={i}>{from + i}</u>)}</em>
      </b>
      {label}
    </div>
  );
}

export function MeDialog({ user, gigs, actions, onPost, onView, onSignOut, onClose }: {
  user: SellerUser; gigs: Listing[]; actions: GigActions;
  onPost: () => void; onView: (l: Listing) => void; onSignOut: () => void; onClose: () => void;
}) {
  const dialog = useModal();
  const sheet = useRef<HTMLDivElement>(null);
  const hand = useRef<HTMLDivElement>(null);
  const jobs = gigs.reduce((s, l) => s + l.completedJobs, 0);
  const asked = gigs.reduce((s, l) => s + l.interest, 0);
  const reviews = gigs.flatMap((l) => l.reviews.map((r) => ({ ...r, gig: l.title })));
  const rating = reviews.length ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10 : null;

  useOnce(() => {
    void play(sheet.current, [{ clipPath: "circle(0 at 50% 100%)" }, { clipPath: "circle(150% at 50% 100%)" }], { duration: 750 });
    // Your notes start as a fanned hand of cards, then deal themselves out.
    const cards = [...(hand.current?.children ?? [])] as HTMLElement[];
    const box = hand.current?.getBoundingClientRect();
    cards.forEach((e, i) => {
      const r = e.getBoundingClientRect();
      const x = box!.left + box!.width / 2 - r.left - r.width / 2;
      const y = box!.top - r.top + 40;
      const fan = `translate(${x}px,${y}px) rotate(${(i - (cards.length - 1) / 2) * 13}deg)`;
      void play(e, [
        { transform: `translate(${x}px,70vh)` },
        { transform: fan, offset: 0.45 }, { transform: fan, offset: 0.62 },
        { transform: "none" },
      ], { duration: 1500, delay: 250 + i * 60 });
    });
  });

  return (
    <dialog id="me" ref={dialog} aria-label="My gigs" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="sh" ref={sheet}>
        <div className="mt">
          {user.picture && <img src={user.picture} alt="" referrerPolicy="no-referrer" />}
          <div><b>{user.name}</b><span>{user.email}</span></div>
          <button className="x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        <h2>Your side of the thread</h2>
        <div className="ct">
          <Count key={`g${gigs.length}`} n={gigs.length} label="gigs live" />
          <Count key={`j${jobs}`} n={jobs} label="jobs done" />
          <Count key={`a${asked}`} n={asked} label="people asked" />
          <div><b>{rating ?? "-"}</b>{reviews.length ? `from ${reviews.length} review${reviews.length === 1 ? "" : "s"}` : "no reviews yet"}</div>
        </div>
        <div className="hd2" ref={hand}>
          {gigs.map((l) => (
            <article key={l.id}>
              <div className="n still" data-k={l.category} style={tint(l.category)}>
                <NoteFace title={l.title} category={l.category} price={l.price} seller={l.interest ? `${l.interest} asked` : "No one has asked yet"} rating={l.rating} />
              </div>
              <div className="un">
                <Knots n={l.completedJobs} />
                <ConfirmCode onConfirm={(c) => actions.confirm(l, c)} />
                <div className="lk">
                  <button onClick={() => actions.edit(l)}>Edit</button>
                  <button onClick={() => onView(l)}>View</button>
                  <button onClick={() => actions.share(l)}>Share</button>
                  <button onClick={() => actions.flyer(l)}>Status flyer</button>
                  <button onClick={() => void actions.remove(l)}>Delete</button>
                </div>
              </div>
            </article>
          ))}
          {!gigs.length && (
            <div className="n still" style={{ ...tint("Other") }}>
              <span className="pin" /><span className="big">Nothing pinned yet</span>
              <span>Post a gig and it lands right here. Posted from another phone? Open your private edit link once.</span>
            </div>
          )}
        </div>
        {reviews.length > 0 && (
          <div className="rw">
            <h3>What buyers said</h3>
            {reviews.slice(0, 10).map((r, i) => <p key={i}><Stars n={r.rating} /> {r.text || "No words, just stars."} <small>{r.gig}</small></p>)}
          </div>
        )}
        <div className="row">
          <button className="b s" onClick={onPost}>{gigs.length ? "Post another" : "Post your gig"}</button>
          <button className="t" onClick={onSignOut}>Sign out</button>
        </div>
      </div>
    </dialog>
  );
}
