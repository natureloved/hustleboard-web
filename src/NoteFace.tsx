import type { CSSProperties, ReactNode } from "react";
import { Doodle } from "./doodles";

export const naira = (amount: number) => `₦${Number(amount || 0).toLocaleString("en-NG")}`;
export const jobsDone = (n: number) => `${n} job${n === 1 ? "" : "s"} done`;

/** Paper colour for each category. */
export const PAPER: Record<string, string> = {
  "Hair & Beauty": "#ffb0cf", Design: "#cdbbff", Repairs: "#ffb684", Tutoring: "#a9cbff",
  "Typing & Printing": "#9ce4e2", Food: "#ffaa9c", Photography: "#ffe08a", Other: "#e6dcc4",
};
export const tint = (category: string) => ({ "--c": PAPER[category] ?? PAPER.Other }) as CSSProperties;

interface FaceProps { title: string; category: string; price: number; seller: string; jobs?: number; rating?: number | null; children?: ReactNode }

/** What is written on the front of a note. */
export function NoteFace({ title, category, price, seller, jobs = 0, rating = null, children }: FaceProps) {
  return (
    <>
      <span className="pin" aria-hidden="true" />
      <small>{category}</small>
      <span className="big">{title}</span>
      <Doodle title={title} category={category} />
      <span className="pr">{naira(price)}</span>
      <span className="by">
        {seller}{jobs > 0 && `, ${jobsDone(jobs)}`}{rating !== null && ` ★ ${rating}`}
      </span>
      {children}
    </>
  );
}

/** One knot on the thread for every finished job. */
export function Knots({ n }: { n: number }) {
  const shown = Math.min(n, 9);
  return (
    <div className="kn">
      <svg viewBox="0 0 320 70" aria-hidden="true">
        <path className="th" d="M0 34Q160 70 320 34" />
        {Array.from({ length: shown }, (_, i) => {
          const x = ((i + 1) * 320) / (shown + 1);
          return (
            <g key={i} transform={`translate(${x} ${34 + Math.sin((x / 320) * Math.PI) * 18})`}>
              <path d="M-9 0C-9-12 9-12 9 0S-9 12-9 0M-7 7L-13 17M7 7L13 17" />
            </g>
          );
        })}
      </svg>
      {n ? `${n} knot${n === 1 ? "" : "s"}, one for every finished job` : "No knots yet. Be the first to tie one"}
    </div>
  );
}
