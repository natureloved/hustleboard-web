import type { CSSProperties, ReactNode } from "react";
import type { Listing } from "./api";

export const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

/** Same note, same tilt, every render: derived from the id, never random. */
export function noteStyle(id: string, index: number, glide = false): CSSProperties {
  let sum = 0;
  for (const ch of id) sum += ch.charCodeAt(0);
  return {
    "--tilt": `${((sum % 5) - 2) * 0.55}deg`,
    "--i": Math.min(index, 8),
    ...(glide ? { viewTransitionName: `note-${id}` } : {}),
  } as CSSProperties;
}

export function Stars({ n }: { n: number }) {
  return <span className="stars" role="img" aria-label={`${n} out of 5 stars`}>{"★".repeat(n)}</span>;
}

type NoteListing = Pick<Listing, "title" | "category" | "price" | "description" | "seller" | "location" | "department" | "level"> &
  Partial<Listing>;

/** What is written on a pinned note. Used on the board, on the homepage and in the form preview. */
export function NoteFace({ listing: l, fair, children }: { listing: NoteListing; fair?: string; children?: ReactNode }) {
  const who = [l.seller, [l.department, l.level && `${l.level} level`].filter(Boolean).join(", "), l.location];
  return (
    <>
      <span className="pin" aria-hidden="true" />
      <span className="note-top">
        <span className="tag">{l.category}</span>
        {!!l.completedJobs && (
          <span className="stamp">{l.completedJobs} job{l.completedJobs === 1 ? "" : "s"} done</span>
        )}
      </span>
      <strong className="note-title">{l.title}</strong>
      <span className="price">{naira(l.price)}</span>
      {fair && <span className="fair">{fair}</span>}
      {l.rating != null && (
        <span className="rating">★ {l.rating} from {l.reviewCount} verified review{l.reviewCount === 1 ? "" : "s"}</span>
      )}
      <span className="note-text">{l.description}</span>
      <span className="meta">
        {who.filter(Boolean).join(" · ")}
        {l.interest !== undefined && (
          <>
            {" · "}
            {l.interest > 0 && <span key={l.interest} className="asked">{l.interest} asked</span>}
          </>
        )}
      </span>
      {(l.identityVerified || l.matricOnFile) && (
        <span className="trust">{l.identityVerified ? "✓ Identity checked" : "Matric on file"}</span>
      )}
      {children}
    </>
  );
}

interface NoteProps {
  listing: Listing;
  index: number;
  fair: string;
  asked: boolean;
  tearing: boolean;
  justPinned: boolean;
  highlighted: boolean;
  reporting: boolean;
  onChat: () => void;
  children?: ReactNode;
}

/** One gig on the board. The chat button is the tear-off tab at the bottom. */
export function Note(p: NoteProps) {
  const state = [p.justPinned && "just-pinned", p.reporting && "flat", p.highlighted && "highlighted"];
  return (
    <article
      id={`gig-${p.listing.id}`}
      className={["note", ...state].filter(Boolean).join(" ")}
      data-cat={p.listing.category}
      style={noteStyle(p.listing.id, p.index, true)}
    >
      <NoteFace listing={p.listing} fair={p.fair}>{p.children}</NoteFace>
      <div className={`tear${p.asked ? " torn" : ""}`}>
        <button className="tab" onClick={p.onChat} disabled={p.tearing}>
          {p.asked ? "Open slip again" : "Chat on WhatsApp"}
        </button>
        {p.tearing && <span className="tab falling" aria-hidden="true">Chat on WhatsApp</span>}
      </div>
    </article>
  );
}
