import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, sessionToken, type GigRequest, type Listing, type SellerUser } from "./api";
import { Board } from "./board";
import { downloadFlyer } from "./flyer";
import { EMPTY_GIG, NeedDialog, PassDialog, PostDialog, type GigForm, type NeedForm } from "./Forms";
import { GigDialog } from "./Gig";
import { Curtain, Torch, upNepa, type CurtainHandle } from "./Light";
import { Mark } from "./Logo";
import { MeDialog } from "./Me";
import { calm, clamp, mix, onFrame, play, setSound } from "./motion";
import { naira, NoteFace, PAPER, tint } from "./NoteFace";
import { Doodle } from "./doodles";
import { say, Toast, type GigActions, type HandshakeCode } from "./parts";
import { SealDialog } from "./Seal";
import { Duo, Foot, Hero, How, Lonely, Needs } from "./sections";

type Light = "waking" | "on" | "off";
type Place = "top" | "board" | "need" | "how" | "foot";
type Report = Awaited<ReturnType<typeof api.adminReports>>["listings"][number];

const CATEGORIES = Object.keys(PAPER);
// Notes for categories nobody has taken yet. They invite the first seller.
const OPEN: Record<string, string> = {
  "Hair & Beauty": "Who fit braid hair?", Design: "Who fit design logo?", Repairs: "Who fit fix phone?",
  Tutoring: "Who fit teach maths?", "Typing & Printing": "Who fit print project?", Food: "Who fit bake cake?",
  Photography: "Who fit snap pictures?", Other: "Who fit run errands?",
};
const SYNONYMS: [RegExp, string][] = [
  [/braid|weave|wig|hair|twist|locs/i, "Hair & Beauty"],
  [/tutor|lesson|maths|math|physics|exam|past question/i, "Tutoring"],
  [/logo|flyer|design|poster|brand/i, "Design"],
  [/repair|screen|phone|laptop|charging/i, "Repairs"],
  [/print|typing|bind|project/i, "Typing & Printing"],
  [/photo|shoot|camera|picture/i, "Photography"],
  [/cake|food|chops|cater|snack/i, "Food"],
];

/** "braids under 8k" becomes a category and a budget. Plain rules, no magic. */
function parseSearch(raw: string) {
  let text = raw;
  let maxPrice = "";
  const budget = text.match(/(?:under|below|max|less than)\s*₦?\s*([\d,]+)\s*(k)?/i);
  if (budget) {
    const amount = Number(budget[1].replace(/,/g, "")) * (budget[2] ? 1000 : 1);
    if (amount > 0) maxPrice = String(amount);
    text = text.replace(budget[0], " ").trim();
  }
  const category = SYNONYMS.find(([pattern]) => pattern.test(text))?.[1] ?? "";
  return { search: category ? "" : text, category, maxPrice };
}

/** Usual price range for a category, once at least three gigs can be compared. */
function fairRange(listings: Listing[], category: string) {
  const p = listings.filter((x) => x.category === category).map((x) => x.price).sort((a, b) => a - b);
  if (p.length < 3) return "";
  return `Usual range for ${category}: ${naira(p[Math.floor(p.length * 0.25)])} to ${naira(p[Math.min(p.length - 1, Math.floor(p.length * 0.75))])}`;
}

const read = <T,>(key: string, fallback: T): T => {
  try { return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? fallback; } catch { return fallback; }
};
const write = (key: string, value: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: just not remembered */ }
};
const tokens = () => read<Record<string, string>>("hb-manage", {});
const saveToken = (id: string, token: string) => write("hb-manage", { ...tokens(), [id]: token });
const codes = () => read<Record<string, string>>("hb-handshakes", {});

interface Cache { listings: Listing[]; requests: GigRequest[] }
const cached = read<Cache>("hb-cache", { listings: [], requests: [] });

// Addresses: #/ #/board #/need #/how #/me #/admin. Hash-routed, so Vercel needs no rewrites.
const address = () => window.location.hash.replace(/^#\/?/, "");

export default function App() {
  const [light, setLight] = useState<Light>("waking");
  const [torchOff, setTorchOff] = useState(false);
  const [trying, setTrying] = useState(false);
  const [listings, setListings] = useState<Listing[]>(cached.listings);
  const [requests, setRequests] = useState<GigRequest[]>(cached.requests);
  const [categories, setCategories] = useState<string[]>(CATEGORIES);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [sort, setSort] = useState("new");
  const [user, setUser] = useState<SellerUser | null>(null);
  const [myIds, setMyIds] = useState<string[]>([]);
  const [toast, setToast] = useState<{ kind: "good" | "bad"; text: string; id: number } | null>(null);
  const [gigId, setGigId] = useState("");
  const [seal, setSeal] = useState<{ listing: Listing; code: string; side: "buyer" | "seller"; jobs: number } | null>(null);
  const [posting, setPosting] = useState<{ form: GigForm; editingId: string } | null>(null);
  const [needing, setNeeding] = useState(false);
  const [needSlip, setNeedSlip] = useState<{ request: GigRequest; url: string } | null>(null);
  const [busyNeed, setBusyNeed] = useState("");
  const [pass, setPass] = useState<{ reason: string; next: () => void } | null>(null);
  const [me, setMe] = useState(false);
  const [sound, setSoundOn] = useState(false);
  const [admin, setAdmin] = useState(() => address() === "admin");
  const [adminKey, setAdminKey] = useState(() => { try { return sessionStorage.getItem("hb-admin") ?? ""; } catch { return ""; } });
  const [reports, setReports] = useState<Report[] | null>(null);
  const [done, setDone] = useState(""); // the gig that was just sealed

  const all = useRef<Listing[]>(cached.listings); // every gig, whatever the filter
  const curtain = useRef<CurtainHandle>(null);
  const opened = useRef(false);
  const board = useRef<Board | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const back = useRef<SVGSVGElement>(null);
  const front = useRef<SVGSVGElement>(null);
  const thrown = useRef<{ id: string; x: number; y: number } | null>(null);
  const lightNow = useRef<Light>("waking");

  const tell = (text: string) => setToast({ kind: "good", text, id: Date.now() });
  const fail = (err: unknown, fallback: string) => setToast({ kind: "bad", text: say(err, fallback), id: Date.now() });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.kind === "bad" ? 6500 : 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // ---------- data ----------
  const plain = !search && !category && !maxPrice && sort === "new";
  const load = useCallback(async () => {
    const wanted = parseSearch(search);
    const get = () => Promise.all([
      api.health(),
      api.categories(),
      api.list({ search: wanted.search, category: category || wanted.category, sort, maxPrice: maxPrice || wanted.maxPrice }),
      api.requests().catch(() => ({ count: 0, requests: [] as GigRequest[] })),
    ]);
    try {
      // Render's free tier sleeps when idle. One quiet second try before saying so.
      const [, cats, data, reqs] = await get().catch(() => new Promise((r) => setTimeout(r, 2500)).then(get));
      const cameBack = opened.current && lightNow.current !== "on";
      lightNow.current = "on";
      if (cameBack) void upNepa().then(() => board.current?.jolt());
      setLight("on");
      setTorchOff(false);
      setCategories(cats.categories);
      setListings(data.listings);
      setRequests(reqs.requests);
      if (!search && !category && !maxPrice && sort === "new") {
        all.current = data.listings;
        write("hb-cache", { listings: data.listings, requests: reqs.requests } satisfies Cache);
      }
    } catch {
      lightNow.current = "off";
      setLight("off");
    }
  }, [search, category, sort, maxPrice]);

  useEffect(() => {
    const t = setTimeout(load, lightNow.current === "waking" ? 0 : 250);
    return () => clearTimeout(t);
  }, [load]);

  const retry = async () => { setTrying(true); await load(); setTrying(false); };

  // ---------- seller account ----------
  const claimAll = async (known: string[]) => {
    for (const [id, token] of Object.entries(tokens())) {
      if (!known.includes(id)) await api.claim(id, token).catch(() => undefined);
    }
    const mine = await api.me();
    setMyIds(mine.myListings);
  };
  useEffect(() => {
    if (!sessionToken()) return;
    api.me().then((m) => {
      setUser(m.user);
      setMyIds(m.myListings);
      void claimAll(m.myListings).catch(() => undefined);
    }).catch((err) => {
      // Only forget the session when the server says it is no longer valid, not when it is asleep.
      if (/not signed in|\(401\)/.test(say(err, ""))) localStorage.removeItem("hb-session");
    });
  }, []);
  const signIn = async (credential: string) => {
    const result = await api.googleSignIn(credential);
    localStorage.setItem("hb-session", result.token);
    await claimAll([]).catch(() => undefined);
    return result.user;
  };
  const signOut = () => {
    localStorage.removeItem("hb-session");
    setUser(null);
    setMyIds([]);
    setMe(false);
    tell("Signed out. Your gigs stay on the board.");
  };
  const needUser = (reason: string, next: () => void) => { if (user) next(); else setPass({ reason, next }); };
  const isMine = (id: string) => Boolean(tokens()[id]) || myIds.includes(id);

  const openPost = (wantedCategory = category) => needUser(
    "Sign in once. Your gigs, jobs and reviews stay on this pass. Buyers never need an account.",
    () => { setMe(false); setPosting({ form: { ...EMPTY_GIG, category: wantedCategory || "Design" }, editingId: "" }); },
  );
  const openMe = () => needUser("Sign in to see your gigs, jobs and reviews.", () => setMe(true));

  const submitGig = async (form: GigForm, from: DOMRect) => {
    const input = { ...form, price: Number(form.price) };
    const editingId = posting?.editingId;
    if (editingId) {
      await api.update(editingId, tokens()[editingId] ?? "", input);
      setPosting(null);
      tell("Your gig is updated.");
    } else {
      const created = await api.create(input);
      if (created.manageToken) saveToken(created.id, created.manageToken);
      setMyIds((ids) => [created.id, ...ids]);
      thrown.current = { id: created.id, x: from.left, y: from.top + 0 };
      setPosting(null);
      tell("Pinned. The thread runs through your gig now.");
      scrollTo(0, boardTop());
      thrown.current.y = from.top + scrollY;
      setListings((ls) => [created, ...ls.filter((l) => l.id !== created.id)]);
    }
    if (plain) await load();
    else { setSearch(""); setCategory(""); setMaxPrice(""); setSort("new"); }
  };

  const submitNeed = async (form: NeedForm) => {
    const created = await api.createRequest({ ...form, budget: Number(form.budget), hours: Number(form.hours) });
    if (created.manageToken) saveToken(created.id, created.manageToken);
    setNeeding(false);
    setRequests((rs) => [...rs, created].sort((a, b) => a.deadline.localeCompare(b.deadline)));
    tell("It's on the line. Sellers can now tap to chat with you.");
    travel("need");
    void load();
  };
  const contactNeed = async (r: GigRequest) => {
    setBusyNeed(r.id);
    try {
      const result = await api.requestContact(r.id);
      setRequests((rs) => rs.map((x) => (x.id === r.id ? { ...x, responses: result.responses } : x)));
      setNeedSlip({ request: r, url: result.whatsappUrl });
    } catch (err) { fail(err, "Could not reach them right now. Try again in a moment."); }
    setBusyNeed("");
  };
  const removeNeed = async (r: GigRequest) => {
    try {
      await api.removeRequest(r.id, tokens()[r.id] ?? "");
      setRequests((rs) => rs.filter((x) => x.id !== r.id));
      tell("Taken down.");
    } catch (err) { fail(err, "Could not take that down. Try again in a moment."); }
  };

  // ---------- what a note can do ----------
  const patch = (id: string, change: Partial<Listing>) => {
    const apply = (ls: Listing[]) => ls.map((l) => (l.id === id ? { ...l, ...change } : l));
    all.current = apply(all.current);
    setListings(apply);
  };
  const siteUrl = `${window.location.origin}${window.location.pathname}`;
  const actions: GigActions = {
    async contact(l) {
      const r = await api.contact(l.id);
      patch(l.id, { interest: r.interest });
      return r.whatsappUrl;
    },
    /** Reuse this browser's code for the gig if it is still good, else make one. */
    async code(l): Promise<HandshakeCode> {
      const stored = codes()[l.id];
      if (stored) {
        try { return { code: stored, status: (await api.handshakeStatus(stored)).status }; } catch { /* expired: make a fresh one */ }
      }
      const fresh = await api.handshake(l.id);
      write("hb-handshakes", { ...codes(), [l.id]: fresh.code });
      return fresh;
    },
    async check(code) { return (await api.handshakeStatus(code)).status; },
    async review(l, code, rating, text) {
      await api.review(l.id, code, rating, text);
      tell("Review posted. Thanks for keeping the board honest.");
    },
    async confirm(l, code) {
      const r = await api.confirmHandshake(l.id, code, tokens()[l.id] ?? "");
      patch(l.id, { completedJobs: r.completedJobs });
      setGigId("");
      setMe(false);
      setSeal({ listing: l, code, side: "seller", jobs: r.completedJobs });
    },
    async report(l, reason) {
      await api.report(l.id, reason);
      tell("Report sent. Thanks, the admin will take a look.");
    },
    async share(l) {
      const url = `${siteUrl}?gig=${l.id}`;
      const text = `${l.title}, ${naira(l.price)} on HustleBoard`;
      try {
        if (navigator.share) await navigator.share({ title: "HustleBoard", text, url });
        else { await navigator.clipboard.writeText(`${text}\n${url}`); tell("Share link copied. Paste it anywhere."); }
      } catch { /* they closed the share sheet */ }
    },
    flyer(l) { void downloadFlyer(l, siteUrl).then(() => tell("Flyer saved. Post it on your Status."), (e) => fail(e, "Could not make the flyer.")); },
    async copyEditLink(l) {
      const token = tokens()[l.id];
      if (!token) return tell("This gig is on your Google account, so sign in on any phone to edit it.");
      try {
        await navigator.clipboard.writeText(`${siteUrl}?manage=${l.id}&token=${token}`);
        tell("Private edit link copied. Keep it secret: anyone with it can edit this gig.");
      } catch { fail(null, "Could not copy. Your edit access is saved in this browser."); }
    },
    edit(l) {
      setGigId("");
      setMe(false);
      setPosting({
        editingId: l.id,
        form: {
          title: l.title, category: l.category, price: String(l.price), description: l.description, seller: l.seller,
          whatsapp: "", location: l.location, department: l.department ?? "", level: l.level ?? "", matric: "",
        },
      });
    },
    async remove(l) {
      try {
        if (isMine(l.id)) await api.remove(l.id, tokens()[l.id] ?? "");
        else await api.remove(l.id, adminKey, true);
        setGigId("");
        all.current = all.current.filter((x) => x.id !== l.id);
        setListings((ls) => ls.filter((x) => x.id !== l.id));
        setMyIds((ids) => ids.filter((x) => x !== l.id));
        tell("Gig taken off the board.");
      } catch (err) { fail(err, "Could not remove that gig."); }
    },
  };

  const sealBuyer = async (l: Listing, code: string) => {
    setGigId("");
    setSeal({ listing: l, code, side: "buyer", jobs: Math.max(1, l.completedJobs) });
    // The seller's tap may have raised the count since this page last loaded.
    try {
      const fresh = (await api.list({})).listings.find((x) => x.id === l.id);
      if (fresh) { patch(l.id, fresh); setSeal((s) => s && { ...s, jobs: Math.max(1, fresh.completedJobs) }); }
    } catch { /* the count catches up on the next load */ }
  };
  const endSeal = () => {
    const l = seal!.listing;
    setSeal(null);
    travel("board", true);
    setTimeout(() => {
      setDone(l.id);
      board.current?.jolt(0.5);
      board.current?.nudge(l.id, 200);
    }, calm() ? 0 : 500);
    setTimeout(() => setDone(""), 6000);
    void load();
  };

  // ---------- moving around ----------
  const boardTop = () => (document.getElementById("board")?.offsetTop ?? 0) + 70;
  function travel(to: Place, near = false) {
    const el = document.getElementById(to);
    const y = to === "top" ? 0 : to === "board" ? boardTop() : (el?.getBoundingClientRect().top ?? 0) + scrollY;
    if (calm()) return scrollTo(0, y);
    if (to === "board" && scrollY < innerHeight * 0.5) {
      // From the headline, ride the scroll so the notes can be seen flying in.
      const a = scrollY;
      const t0 = performance.now();
      const ride = (t: number) => {
        const q = clamp((t - t0) / 1900);
        scrollTo(0, mix(a, y, q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2));
        if (q < 1) requestAnimationFrame(ride);
      };
      requestAnimationFrame(ride);
    } else if (near || Math.abs(y - scrollY) < innerHeight * 0.8) scrollTo({ top: y, behavior: "smooth" });
    else void curtain.current?.cover(() => scrollTo(0, y));
  }
  const visit = (where: string) => {
    setAdmin(where === "admin");
    if (where === "me") openMe();
    else if (where === "admin") setTimeout(() => travel("foot"), 50);
    else travel((["board", "need", "how"].includes(where) ? where : "top") as Place);
  };
  const go = (where: string) => {
    if (where !== "me" && address() !== where) history.pushState(null, "", `#/${where}`);
    visit(where);
  };
  const visitNow = useRef(visit);
  visitNow.current = visit;
  useEffect(() => {
    history.scrollRestoration = "manual";
    const onMove = () => visitNow.current(address());
    addEventListener("popstate", onMove);
    return () => removeEventListener("popstate", onMove);
  }, []);

  // Private edit link: ?manage=<id>&token=<token> is saved to this browser,
  // then the secret is taken out of the address bar.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = q.get("manage");
    const token = q.get("token");
    if (!id || !token) return;
    saveToken(id, token);
    tell("Edit access saved on this browser. Open your gig to edit it.");
    q.delete("manage");
    q.delete("token");
    history.replaceState(null, "", `${window.location.pathname}${String(q) && `?${q}`}#/board`);
  }, []);

  const onOpen = (withLight: boolean) => {
    opened.current = true;
    // The light can come back in the instant between the two checks.
    if (!withLight && lightNow.current === "on" && !calm()) void upNepa().then(() => board.current?.jolt());
    if (address()) visitNow.current(address());
  };

  // Shared gig: ?gig=<id> goes to the board and opens that note, once.
  const linked = useRef(new URLSearchParams(window.location.search).get("gig"));
  useEffect(() => {
    if (!linked.current || light !== "on") return;
    const id = linked.current;
    linked.current = null;
    if (!listings.some((l) => l.id === id)) { tell("That gig is no longer on the board."); return; }
    const t = setInterval(() => {
      if (!opened.current) return;
      clearInterval(t);
      travel("board");
      setTimeout(() => setGigId(id), calm() ? 0 : 2300);
    }, 120);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [light, listings]);

  // ---------- the board ----------
  useLayoutEffect(() => {
    const b = new Board(grid.current!, back.current!, front.current!);
    board.current = b;
    return () => { b.destroy(); board.current = null; };
  }, []);
  const spots = useMemo(() => {
    if (!plain) return [];
    const taken = new Set(listings.map((l) => l.category));
    return categories.filter((c) => OPEN[c] && !taken.has(c)).slice(0, Math.max(0, 8 - listings.length));
  }, [plain, listings, categories]);
  const onBoard = `${listings.map((l) => l.id)}|${spots}`;
  useLayoutEffect(() => {
    board.current?.sync(thrown.current);
    thrown.current = null;
  }, [onBoard, listings, light]);

  const gig = listings.find((l) => l.id === gigId) ?? all.current.find((l) => l.id === gigId);
  const mineList = useMemo(
    () => [...new Map([...all.current, ...listings].map((l) => [l.id, l])).values()].filter((l) => myIds.includes(l.id)),
    [listings, myIds],
  );
  const empty = light === "on" && !listings.length && !spots.length;

  return (
    <>
      <Curtain ref={curtain} ready={light === "on"} failed={light === "off"} onOpen={onOpen} />
      <Nav
        light={light} user={user} sound={sound}
        onSound={() => { setSound(!sound); setSoundOn(!sound); }}
        onGo={go} onPost={() => openPost()} onRetry={retry}
      />

      <div className="shot" id="top">
        <Hero live={light === "on"}>
          <button className="b" onClick={() => go("board")}>Browse the board</button>
          <button className="b g" onClick={() => openPost("")}>Post your gig</button>
        </Hero>

        <section id="board">
          <div className="bg" />
          <Duo />
          <div className="w">
            <div className="hd">
              <h2>The board</h2>
              <p>Real gigs from ACU students. Tap a note to turn it over, then tear off the strip to chat.</p>
            </div>
            <div className="find" role="search">
              <input type="search" aria-label="Search gigs" placeholder="Try: braids under 8k" value={search} onChange={(e) => setSearch(e.target.value)} />
              <select aria-label="Highest price" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}>
                <option value="">Any price</option><option value="3000">Up to ₦3k</option><option value="5000">Up to ₦5k</option>
                <option value="10000">Up to ₦10k</option><option value="20000">Up to ₦20k</option>
              </select>
              <select aria-label="Sort gigs" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="new">Newest</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option>
              </select>
            </div>
            <div className="chips" role="group" aria-label="Category">
              {["", ...categories].map((c) => (
                <button key={c || "all"} aria-pressed={category === c} onClick={() => setCategory(category === c ? "" : c)}>{c || "All"}</button>
              ))}
            </div>
            <main id="grid" ref={grid}>
              <svg id="back" ref={back} aria-hidden="true" />
              <svg id="front" ref={front} aria-hidden="true" />
              {listings.map((l) => (
                <button key={l.id} id={`gig-${l.id}`} data-card={l.id} className="n" data-k={l.category} style={tint(l.category)} onClick={() => setGigId(l.id)}>
                  <NoteFace title={l.title} category={l.category} price={l.price} seller={l.seller} jobs={l.completedJobs} rating={l.rating} />
                  {done === l.id && <span className="stp slam">Job done</span>}
                </button>
              ))}
              {spots.map((c) => (
                <button key={`open-${c}`} data-card={`open-${c}`} className="n open" style={tint(c)} onClick={() => openPost(c)}>
                  <span className="pin" aria-hidden="true" />
                  <small>{c}</small>
                  <span className="big">{OPEN[c]}</span>
                  <Doodle title="" category={c} />
                  <span className="by">{light === "on" ? "Take this spot" : "No light yet"}</span>
                </button>
              ))}
              {empty && (
                <div className="none">
                  <Lonely />
                  <h3>Nobody dey here o</h3>
                  <p>No gig matches that yet. Be the other half.</p>
                  <button className="b s" onClick={() => openPost()}>Post this gig</button>
                </div>
              )}
            </main>
          </div>
        </section>
      </div>

      <Needs requests={requests} mine={(id) => Boolean(tokens()[id])} busyId={busyNeed} onContact={contactNeed} onRemove={removeNeed} onAdd={() => setNeeding(true)} />
      <How />
      <Foot onPost={() => openPost()}>
        {admin && (
          <Admin
            adminKey={adminKey} listings={listings} reports={reports}
            onKey={(k) => { setAdminKey(k); try { sessionStorage.setItem("hb-admin", k); } catch { /* not kept */ } }}
            onReports={async () => { try { setReports((await api.adminReports(adminKey)).listings); } catch (e) { fail(e, "Could not load reports."); } }}
            onVerify={async (l) => {
              try { await api.adminVerify(l.id, adminKey, !l.identityVerified); tell(l.identityVerified ? "Badge removed." : "Identity checked badge added."); void load(); } catch (e) { fail(e, "Check the admin key."); }
            }}
            onRemove={(l) => void actions.remove(l)}
          />
        )}
      </Foot>

      {gig && !seal && (
        <GigDialog
          key={gig.id} listing={gig} fair={fairRange(all.current, gig.category)} mine={isMine(gig.id)} admin={Boolean(adminKey)}
          actions={actions} onSealed={(l, code) => void sealBuyer(l, code)} onClose={() => setGigId("")}
        />
      )}
      {seal && (
        <SealDialog
          listing={seal.listing} code={seal.code} side={seal.side} jobs={seal.jobs} onDone={endSeal}
          onReview={async (rating, text) => { await actions.review(seal.listing, seal.code, rating, text); endSeal(); }}
        />
      )}
      {posting && (
        <PostDialog initial={posting.form} editing={Boolean(posting.editingId)} categories={categories} onSubmit={submitGig} onClose={() => setPosting(null)} />
      )}
      {needing && <NeedDialog categories={categories} onSubmit={submitNeed} onClose={() => setNeeding(false)} />}
      {needSlip && <NeedSlip request={needSlip.request} url={needSlip.url} onClose={() => setNeedSlip(null)} />}
      {pass && (
        <PassDialog
          reason={pass.reason} signIn={signIn}
          onDone={(u) => { const next = pass.next; setPass(null); if (u) { setUser(u); next(); } }}
        />
      )}
      {me && user && (
        <MeDialog
          user={user} gigs={mineList} actions={actions} onPost={() => openPost("")} onSignOut={signOut} onClose={() => setMe(false)}
          onView={(l) => { setMe(false); travel("board", true); setTimeout(() => setGigId(l.id), calm() ? 0 : 700); }}
        />
      )}
      {light === "off" && !torchOff && <Torch hasGigs={listings.length > 0} trying={trying} onRetry={retry} onDismiss={() => setTorchOff(true)} />}
      {toast && <Toast key={toast.id} kind={toast.kind} onClose={() => setToast(null)}>{toast.text}</Toast>}
    </>
  );
}

// ---------- navigation: links on top for laptops, a thumb dock on phones ----------
const BAR: [string, string, boolean][] = [["foot", "var(--cream)", false], ["how", "var(--ink)", true], ["need", "var(--sun)", false], ["board", "var(--felt)", true]];

function Nav({ light, user, sound, onSound, onGo, onPost, onRetry }: {
  light: Light; user: SellerUser | null; sound: boolean;
  onSound: () => void; onGo: (where: string) => void; onPost: () => void; onRetry: () => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const [tab, setTab] = useState(0);
  useEffect(() => {
    let was = "?", at = 0;
    return onFrame(() => {
      // The bar takes the colour of whatever section is under it.
      const hit = BAR.find(([id]) => (document.getElementById(id)?.getBoundingClientRect().top ?? 1e6) < (id === "board" ? -36 : 30));
      const how = hit?.[0] === "how" && document.querySelector("#how .lk");
      const colour = how ? "var(--green)" : hit?.[1] ?? "";
      if (colour !== was) {
        was = colour;
        nav.current!.style.background = colour;
        nav.current!.classList.toggle("on", Boolean(hit?.[2]));
      }
      const r = document.getElementById("need")!.getBoundingClientRect();
      const now = r.top < innerHeight * 0.5 && r.bottom > innerHeight * 0.3 ? 1 : 0;
      if (now !== at) { at = now; setTab(now); }
    });
  }, []);
  const pill = light === "on" ? null : light === "waking"
    ? <span className="pill" role="status">No light yet</span>
    : <button className="pill" onClick={onRetry}>No light. Try again</button>;
  return (
    <>
      <nav className="top" ref={nav} aria-label="Main">
        <button className="lo" aria-label="HustleBoard, home" onClick={() => onGo("")}><Mark /><span className="wordmark"><b>Hustle</b>Board</span></button>
        {pill}
        <button className="l" onClick={() => onGo("board")}>Board</button>
        <button className="l" onClick={() => onGo("need")}>I need</button>
        <button className="l" onClick={() => onGo("how")}>How it works</button>
        <button className="l" onClick={() => onGo("me")}>{user ? "My gigs" : "Sign in"}</button>
        <button className="snd" aria-pressed={sound} onClick={onSound}>{sound ? "Sound on" : "Sound off"}</button>
        <button className="b" onClick={onPost}>Post your gig</button>
      </nav>
      <nav className="dock" aria-label="Quick actions">
        <i style={{ transform: `translateX(${tab * 100}%)` }} />
        <button className={tab === 0 ? "on" : ""} onClick={() => onGo("board")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v9H4zM13 4h7v6h-7zM4 16h7v4H4zM13 13h7v7h-7z" /></svg>Board</button>
        <button className={tab === 1 ? "on" : ""} onClick={() => onGo("need")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5q10 5 20 0M7 7v10h10V7" /></svg>I need</button>
        <button onClick={onPost}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16" /></svg>Post</button>
        <button onClick={() => onGo("me")}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21q0-7 8-7t8 7" /></svg>{user ? "Me" : "Sign in"}</button>
      </nav>
    </>
  );
}

/** The slip a seller gets for answering a request. */
function NeedSlip({ request: r, url, onClose }: { request: GigRequest; url: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const slip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
    void play(slip.current, [{ transform: "translateY(110dvh) rotate(18deg)" }, { transform: "translateY(-14px) rotate(-3deg)", offset: 0.7 }, { transform: "none" }], { duration: 800 });
  }, []);
  return (
    <dialog id="needslip" ref={dialog} aria-label="Chat about this request" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <div className="sc" onClick={onClose} />
      <div className="slip" ref={slip}>
        <h2>Go and help {r.buyer}</h2>
        <p>{r.title}, {naira(r.budget)}</p>
        <p className="sf">Agree the price and a public place to meet before you start.</p>
        <a className="b" href={url} target="_blank" rel="noreferrer">Open WhatsApp</a>
        <button className="t" onClick={onClose}>Close</button>
      </div>
    </dialog>
  );
}

/** Unlisted: only at #/admin. The key itself is checked by the server. */
function Admin({ adminKey, listings, reports, onKey, onReports, onVerify, onRemove }: {
  adminKey: string; listings: Listing[]; reports: Report[] | null;
  onKey: (k: string) => void; onReports: () => void; onVerify: (l: Listing) => void; onRemove: (l: Listing) => void;
}) {
  return (
    <div className="adm">
      <h3>Admin</h3>
      <input type="password" aria-label="Admin key" placeholder="Admin key" value={adminKey} onChange={(e) => onKey(e.target.value)} />
      {adminKey && <button className="b" onClick={onReports}>View reports</button>}
      {adminKey && listings.map((l) => (
        <article key={l.id}>
          <b>{l.title}</b> by {l.seller}{l.matricOnFile ? ", matric on file" : ""}{l.identityVerified ? ", identity checked" : ""}
          <div className="lk">
            <button onClick={() => onVerify(l)}>{l.identityVerified ? "Remove badge" : "Mark identity checked"}</button>
            <button className="bad" onClick={() => onRemove(l)}>Remove gig</button>
          </div>
        </article>
      ))}
      {reports && (reports.length ? reports.map((r) => (
        <article key={r.id}>
          <b>{r.title}</b> by {r.seller}: {r.reports} report{r.reports === 1 ? "" : "s"}
          <ul>{r.reportDetails.map((d, i) => <li key={i}>{d.reason} ({new Date(d.at).toLocaleString()})</li>)}</ul>
        </article>
      )) : <p>No reports yet.</p>)}
    </div>
  );
}
