import { useEffect, useRef, type CSSProperties, type ReactNode, type Ref } from "react";
import { BUYER, SELLER } from "./Logo";
import { addEyes } from "./motion";

/** One half of the H with its eyes. kind 0 is the seller, 1 is the buyer. */
export function Half({ kind, ref, transform }: { kind: 0 | 1; ref?: Ref<SVGGElement>; transform?: string }) {
  return (
    <g className="q" ref={ref} transform={transform}>
      <path className={kind ? "bu" : "se"} d={kind ? BUYER : SELLER} />
      {(kind ? [90.5, 101.5] : [18.5, 29.5]).map((x) => (
        <g key={x}>
          <g className="o">
            <circle className="wt" cx={x} cy="24" r="5.4" />
            <circle className="pu" cx={x} cy="24" r="2.7" />
          </g>
          <path className="hp" d={`M${x - 4.4} 26q4.4-7.5 8.8 0`} />
        </g>
      ))}
    </g>
  );
}

interface CreatureProps {
  viewBox?: string;
  className?: string;
  style?: CSSProperties;
  happy?: boolean;
  svgRef?: Ref<SVGSVGElement>;
  children: ReactNode;
}

/** An SVG whose halves look around. Put one or two <Half> inside. */
export function Creature({ viewBox = "0 0 120 120", className = "", style, happy, svgRef, children }: CreatureProps) {
  const own = useRef<SVGSVGElement>(null);
  useEffect(() => addEyes(own.current!), []);
  return (
    <svg
      ref={(el) => {
        own.current = el;
        if (typeof svgRef === "function") svgRef(el);
        else if (svgRef) svgRef.current = el;
      }}
      className={`grip ${className}${happy ? " hap" : ""}`}
      viewBox={viewBox}
      style={style}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}
