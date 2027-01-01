import { calm } from "./motion";

// Small drawings that do the job they advertise: the braid braids itself, the
// cracked phone heals. They are fixed strings, never user text, so setting
// them as HTML is safe. The a1 to a13 classes are animated in styles.css.
const mo = (p: string) => calm() ? "":`<animateMotion dur="4s" repeatCount="indefinite" calcMode="linear" keyTimes="0;.6;1" keyPoints="0;1;1" path="${p}"/>`;
const c1 = 'M14 60C30 4 52 4 60 40S92 72 106 18';
const c2 = 'M18 60Q38 -24 62 38T108 16';
const DOODLES = {
  braid:[0,1,2,3,4,5].map(i=>{const x=16+i*15,y=i%2?44:34;return`<g class="a1" style="--i:${i}"><ellipse cx="${x}" cy="${y}" rx="14" ry="8.5" transform="rotate(${i%2?-34:34} ${x} ${y})" fill="#14201a" stroke="#ffb0cf" stroke-width="3"/></g>`}).join('')+'<g class="a2"><path d="M100 39q9 1 12 10"/><circle cx="113" cy="54" r="5.5" fill="#ffc629"/></g>',
  pen:`<path class="a3" pathLength="1" d="${c1}"/><rect x="9" y="55" width="10" height="10" fill="#fffdf6" stroke-width="3"/><g>${mo(c1)}<path d="M0 0L4-17L13-12Z" fill="#ffc629" stroke-width="3"/></g>`,
  phone:'<g class="a4"><rect x="40" y="4" width="40" height="70" rx="8" fill="#fffdf6"/><rect class="a5" x="46" y="12" width="28" height="50" rx="2" fill="#0f7a3d" stroke="none"/><path class="a6" stroke-width="2.6" d="M46 22L57 31L52 42L65 48L74 44M57 31L70 18M52 42L49 56"/><path class="a7" d="M53 37L59 44L68 29" stroke="#ffc629" stroke-width="5"/></g>',
  graph:`<path d="M16 6V68H112"/><path class="a3" pathLength="1" d="${c2}" stroke="#c81e1e"/><circle r="5.5" fill="#ffc629" stroke-width="3">${mo(c2)}</circle>`,
  print:'<g class="a8"><rect x="39" y="24" width="42" height="29" fill="#fffdf6" stroke-width="3"/><path stroke-width="2.6" d="M46 41H74M46 47H66"/></g><rect x="40" y="6" width="40" height="22" fill="#fffdf6"/><rect x="24" y="24" width="72" height="30" rx="6" fill="#ffc629"/><path d="M36 44H84M86 33H86"/>',
  cake:'<path d="M12 72H108"/><rect x="26" y="42" width="68" height="28" rx="5" fill="#fffdf6"/><path d="M26 52q8.5 11 17 0t17 0 17 0 17 0" fill="#fffdf6"/><path d="M42 42V27M60 42V23M78 42V27"/>'+[[42,18],[60,14],[78,18]].map(([x,y],i)=>`<path class="a9" style="--i:${i}" d="M${x} ${y-9}q8 9 0 15q-8-6 0-15" fill="#ffc629" stroke="#c81e1e" stroke-width="2.4"/>`).join(''),
  horn:'<path d="M32 49L38 68H47L43 53" fill="#fffdf6"/><path d="M26 31L66 12V64L26 47Z" fill="#ffc629"/><path d="M26 31H18V47H26"/>'+['M77 29q7 9 0 18','M89 21q13 17 0 34','M101 13q19 25 0 50'].map((d,i)=>`<path class="a10" style="--i:${i}" d="${d}"/>`).join(''),
  fan:'<rect x="28" y="6" width="62" height="44" rx="5" fill="#fffdf6"/><path d="M16 64H102L92 50H26Z" fill="#ffc629"/><g class="a11"><path d="M59 28q-3-16 9-14q4 9-9 14q15 6 8 15q-10 0-8-15q-13 10-17 0q3-8 17 0" fill="#14201a" stroke-width="2"/></g>'+[0,1,2].map(i=>`<circle class="a12" style="--i:${i}" cx="92" cy="${24+i*9}" r="4" stroke-width="2.6"/>`).join(''),
  cam:'<path d="M44 20L50 10H70L76 20" fill="#fffdf6"/><rect x="24" y="20" width="72" height="48" rx="7" fill="#fffdf6"/><circle cx="60" cy="44" r="15" fill="#14201a"/><circle cx="55" cy="39" r="3.5" fill="#fff" stroke="none"/><path class="a13" d="M88 2L91 12L101 15L91 18L88 28L85 18L75 15L85 12Z" fill="#ffc629" stroke-width="2.6"/>',
  box:'<g class="a2"><path d="M30 30L60 18L90 30" fill="#ffc629"/></g><rect x="32" y="32" width="56" height="38" rx="4" fill="#fffdf6"/><path d="M60 32V70M32 48H88" stroke-width="3"/>',
};

const BY_CATEGORY: Record<string, keyof typeof DOODLES> = {
  "Hair & Beauty": "braid", Design: "pen", Repairs: "phone", Tutoring: "graph",
  "Typing & Printing": "print", Food: "cake", Photography: "cam", Other: "box",
};

export function doodleHtml(title: string, category: string) {
  const key =
    category === "Design" && /poster|banner|event/i.test(title) ? "horn"
    : category === "Repairs" && /laptop|computer|\bpc\b/i.test(title) ? "fan"
    : BY_CATEGORY[category] ?? "box";
  return DOODLES[key];
}

export function Doodle({ title, category }: { title: string; category: string }) {
  return (
    <svg
      className="dd"
      viewBox="0 0 120 78"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: doodleHtml(title, category) }}
    />
  );
}
