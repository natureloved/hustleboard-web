import { useCallback, useEffect, useRef, useState } from "react";
import { api, type GigRequest, type Listing } from "./api";
import { downloadFlyer } from "./flyer";

type ApiState = "checking" | "online" | "offline";

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

const VERBS = ["do it", "design it", "braid it", "tutor it", "fix it", "print it", "shoot it"];

const SYNONYMS: [RegExp, string][] = [
  [/braid|weave|wig|hair|twist|locs/i, "Hair & Beauty"],
  [/tutor|lesson|maths|math|physics|exam|past question/i, "Tutoring"],
  [/logo|flyer|design|poster|brand/i, "Design"],
  [/repair|screen|phone|laptop|charging/i, "Repairs"],
  [/print|typing|bind|project/i, "Typing & Printing"],
  [/photo|shoot|camera|picture/i, "Photography"],
  [/cake|food|chops|cater|snack/i, "Food"],
];

/** "braids under 8k" -> category + budget. Plain words, no gimmick. */
function parseSearch(raw: string): { search: string; category: string; maxPrice: string } {
  let text = raw;
  let maxPrice = "";
  const budget = text.match(/(?:under|below|max|less than)\s*₦?\s*([\d,]+)\s*(k)?/i);
  if (budget) {
    const amount = Number(budget[1].replace(/,/g, "")) * (budget[2] ? 1000 : 1);
    if (amount > 0) maxPrice = String(amount);
    text = text.replace(budget[0], " ").trim();
  }
  let category = "";
  for (const [pattern, cat] of SYNONYMS) {
    if (pattern.test(text)) { category = cat; break; }
  }
  return { search: category ? "" : text, category, maxPrice };
}

function timeLeft(deadline: string): string {
  const ms = new Date(deadline).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const hours = Math.floor(ms / 3600_000);
  if (hours < 1) return `${Math.max(1, Math.floor(ms / 60_000))}m left`;
  if (hours < 24) return `${hours}h left`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h left`;
}

function useCountUp(target: number) {
  const [value, setValue] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = from.current;
    if (start === target) return;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 700);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(start + (target - start) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return value;
}

export default function App() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [apiState, setApiState] = useState<ApiState>("checking");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("new");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adminKey, setAdminKey] = useState("");
  const [reportingId, setReportingId] = useState("");
  const [reportReason, setReportReason] = useState("");
  const [sendingReport, setSendingReport] = useState(false);
  const [highlightId, setHighlightId] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [tab, setTab] = useState<"gigs" | "needs">("gigs");
  // Two pages, hash-routed so Vercel needs no rewrites:
  // #/ is the homepage, #/board is the dashboard.
  const [route, setRoute] = useState<"home" | "board">(
    window.location.hash.startsWith("#/board") ? "board" : "home",
  );
  useEffect(() => {
    const onHash = () => {
      setRoute(window.location.hash.startsWith("#/board") ? "board" : "home");
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const goBoard = () => { window.location.hash = "#/board"; };
  const [requests, setRequests] = useState<GigRequest[]>([]);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestForm, setRequestForm] = useState({ title: "", category: "Hair & Beauty", budget: "", buyer: "", whatsapp: "", hours: "48" });
  const [editingId, setEditingId] = useState("");
  const [handshake, setHandshake] = useState<{ listingId: string; code: string; status: string } | null>(null);
  const [confirmCode, setConfirmCode] = useState("");
  const [reviewForm, setReviewForm] = useState({ rating: 5, text: "" });
  const manageTokens = (): Record<string, string> => {
    try { return JSON.parse(localStorage.getItem("hb-manage") ?? "{}"); } catch { return {}; }
  };
  const saveToken = (id: string, token: string) => {
    localStorage.setItem("hb-manage", JSON.stringify({ ...manageTokens(), [id]: token }));
  };
  const [adminReports, setAdminReports] = useState<
    { id: string; title: string; seller: string; reports: number; reportDetails: { reason: string; at: string }[] }[] | null
  >(null);
  const [showAdmin, setShowAdmin] = useState(false);
  const [form, setForm] = useState({
    title: "",
    category: "Design",
    price: "",
    description: "",
    seller: "",
    whatsapp: "",
    location: "",
    department: "",
    level: "",
    matric: "",
  });

  const load = useCallback(async () => {
    try {
      const parsed = parseSearch(search);
      const [health, cats, data, reqs] = await Promise.all([
        api.health(),
        api.categories(),
        api.list({
          search: parsed.search,
          category: category || parsed.category,
          sort,
          maxPrice: maxPrice || parsed.maxPrice,
        }),
        api.requests().catch(() => ({ count: 0, requests: [] })),
      ]);
      setApiState(health.status === "ok" ? "online" : "offline");
      setCategories(cats.categories);
      setListings(data.listings);
      setRequests(reqs.requests);
      setError("");
    } catch {
      // Render's free tier sleeps when idle; the first request can take a
      // while or fail while the container wakes. Say so, offer a retry.
      setApiState("offline");
      setError(
        "Can't reach the backend yet. On Render's free tier it sleeps when idle, so give it a few seconds and retry.",
      );
    }
  }, [search, category, sort, maxPrice]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const totalInterest = listings.reduce((sum, l) => sum + l.interest, 0);
  const [verb, setVerb] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setVerb((v) => (v + 1) % VERBS.length), 2200);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    if (!error || apiState === "offline") return;
    const id = setTimeout(() => setError(""), 6000);
    return () => clearTimeout(id);
  }, [error, apiState]);
  const listingCount = useCountUp(listings.length);
  const categoryCount = useCountUp(categories.length);
  const interestCount = useCountUp(totalInterest);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      if (editingId) {
        await api.update(editingId, manageTokens()[editingId], { ...form, price: Number(form.price) });
        setEditingId("");
        setNotice("Your gig is updated.");
      } else {
        const created = await api.create({ ...form, price: Number(form.price) });
        if (created.manageToken) saveToken(created.id, created.manageToken);
        setNotice("Your gig is live on the board. This browser can edit or delete it anytime.");
      }
      setForm({ title: "", category: "Design", price: "", description: "", seller: "", whatsapp: "", location: "", department: "", level: "", matric: "" });
      setShowForm(false);
      setSearch("");
      setCategory("");
      setSort("new");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post that gig.");
    } finally {
      setSaving(false);
    }
  }

  async function contact(listing: Listing) {
    setNotice("");
    // Open the tab synchronously inside the tap, or Safari blocks it as a
    // popup once the network call resolves. Then navigate it.
    const tab = window.open("", "_blank");
    try {
      const result = await api.contact(listing.id);
      setListings((ls) =>
        ls.map((l) => (l.id === listing.id ? { ...l, interest: result.interest } : l)),
      );
      if (tab) tab.location.href = result.whatsappUrl;
      else window.location.href = result.whatsappUrl;
      // The handshake code is born at chat time and saved in this browser.
      // After the job, the buyer hands it to the seller to confirm.
      try {
        const hs = await api.handshake(listing.id);
        localStorage.setItem("hb-handshakes", JSON.stringify({ ...storedCodes(), [listing.id]: hs.code }));
        setHandshake({ listingId: listing.id, code: hs.code, status: hs.status });
      } catch { /* chat still worked; code can be made later via Job done */ }
    } catch {
      tab?.close();
      setError("Could not reach the seller right now. Try again in a moment.");
    }
  }

  async function copyEditLink(listing: Listing) {
    const token = manageTokens()[listing.id];
    if (!token) return;
    const url = `${window.location.origin}${window.location.pathname}?manage=${listing.id}&token=${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Private edit link copied. Keep it secret, anyone with it can edit this gig.");
    } catch {
      setError("Could not copy. Your edit access is saved in this browser.");
    }
  }

  async function contactRequest(request: GigRequest) {
    const tab = window.open("", "_blank");
    try {
      const result = await api.requestContact(request.id);
      setRequests((rs) => rs.map((r) => (r.id === request.id ? { ...r, responses: result.responses } : r)));
      if (tab) tab.location.href = result.whatsappUrl;
      else window.location.href = result.whatsappUrl;
    } catch {
      tab?.close();
      setError("Could not reach them right now. Try again in a moment.");
    }
  }

  async function submitRequest(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await api.createRequest({
        ...requestForm,
        budget: Number(requestForm.budget),
        hours: Number(requestForm.hours),
      });
      if (created.manageToken) saveToken(created.id, created.manageToken);
      setRequestForm({ title: "", category: "Hair & Beauty", budget: "", buyer: "", whatsapp: "", hours: "48" });
      setShowRequestForm(false);
      setNotice("Your request is live. Sellers can now tap to chat you.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post that request.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(listing: Listing) {
    setEditingId(listing.id);
    setForm({
      title: listing.title, category: listing.category, price: String(listing.price),
      description: listing.description, seller: listing.seller,
      whatsapp: "", location: listing.location,
      department: listing.department ?? "", level: listing.level ?? "", matric: "",
    });
    setShowForm(true);
    requestAnimationFrame(() =>
      document.getElementById("post")?.scrollIntoView({ behavior: "smooth" }));
    setNotice("Editing your gig. Re-enter your WhatsApp number to save.");
  }

  async function startHandshake(listing: Listing) {
    const stored = storedCodes()[listing.id];
    if (stored) {
      try {
        const status = await api.handshakeStatus(stored);
        setHandshake({ listingId: listing.id, code: stored, status: status.status });
        return;
      } catch { /* stale code, make a fresh one below */ }
    }
    try {
      const result = await api.handshake(listing.id);
      localStorage.setItem("hb-handshakes", JSON.stringify({ ...storedCodes(), [listing.id]: result.code }));
      setHandshake({ listingId: listing.id, code: result.code, status: result.status });
    } catch {
      setError("Could not create a handshake code right now.");
    }
  }

  async function checkHandshake() {
    if (!handshake) return;
    try {
      const result = await api.handshakeStatus(handshake.code);
      setHandshake({ ...handshake, status: result.status });
      if (result.status === "pending") setNotice("Not confirmed yet. Give the seller the code to enter.");
    } catch {
      setError("Could not check that code.");
    }
  }

  async function confirmHandshake(listing: Listing) {
    try {
      const result = await api.confirmHandshake(listing.id, confirmCode.trim());
      setConfirmCode("");
      setNotice(`Handshake confirmed. ${result.completedJobs} job${result.completedJobs === 1 ? "" : "s"} completed on your badge.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code did not work.");
    }
  }

  async function submitReview(listing: Listing) {
    if (!handshake) return;
    try {
      await api.review(listing.id, handshake.code, reviewForm.rating, reviewForm.text);
      setHandshake(null);
      setReviewForm({ rating: 5, text: "" });
      setNotice("Review posted. Thanks for keeping the board honest.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post that review.");
    }
  }

  async function report(listing: Listing) {
    const reason = reportReason.trim();
    if (reason.length < 3) {
      setError("Tell us what happened, in a few words, so the admin knows the offense.");
      return;
    }
    setSendingReport(true);
    try {
      await api.report(listing.id, reason);
      setReportingId("");
      setReportReason("");
      setNotice("Report sent with your reason. Thanks, the admin will take a look.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send that report. Try again in a moment.");
    } finally {
      setSendingReport(false);
    }
  }

  async function loadReports() {
    try {
      const data = await api.adminReports(adminKey);
      setAdminReports(data.listings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load reports.");
    }
  }

  async function remove(listing: Listing) {
    try {
      const token = manageTokens()[listing.id];
      if (token) await api.remove(listing.id, token);
      else await api.remove(listing.id, adminKey, true);
      setListings((ls) => ls.filter((l) => l.id !== listing.id));
      setNotice("Listing removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove that listing.");
    }
  }

  // Private edit link: ?manage=<id>&token=<token> saves the token to this
  // browser, then cleans the URL so the secret does not sit in history.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const manageId = params.get("manage");
    const token = params.get("token");
    if (manageId && token) {
      saveToken(manageId, token);
      setNotice("Edit access saved on this browser. You can edit or delete that gig here.");
      params.delete("manage");
      params.delete("token");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}#board`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const storedCodes = (): Record<string, string> => {
    try { return JSON.parse(localStorage.getItem("hb-handshakes") ?? "{}"); } catch { return {}; }
  };

  // Deep link: ?gig=<id> scrolls to and highlights that listing.
  useEffect(() => {
    const gig = new URLSearchParams(window.location.search).get("gig");
    if (!gig || listings.length === 0) return;
    if (route !== "board") { goBoard(); return; }
    const el = document.getElementById(`gig-${gig}`);
    if (el) {
      setHighlightId(gig);
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      const t = setTimeout(() => setHighlightId(""), 3500);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listings, route]);

  async function share(listing: Listing) {
    const url = `${window.location.origin}${window.location.pathname}?gig=${listing.id}`;
    const text = `${listing.title} - ${naira(listing.price)} on HustleBoard`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "HustleBoard", text, url });
      } else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setNotice("Share link copied. Paste it anywhere.");
      }
    } catch {
      // User cancelled the share sheet; nothing to do.
    }
  }

  const openPost = () => {
    setTab("gigs");
    setShowForm(true);
    if (route !== "board") goBoard();
    setTimeout(() =>
      document.getElementById("post")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  return (
    <div className="page">
      <nav className="nav">
        <a className="logo" href="#/">Hustle<span>Board</span></a>
        <div className="nav-links">
          <a href="#/" className={route === "home" ? "active" : ""}>Home</a>
          <a href="#/board" className={route === "board" ? "active" : ""}>The board</a>
        </div>
        <div className={`api-pill ${apiState}`}>
          <span className="dot" />
          {apiState === "online"
            ? "Backend connected"
            : apiState === "checking"
              ? "Checking backend..."
              : "Backend unreachable"}
        </div>
        <button className="primary nav-cta" onClick={openPost}>Post your gig</button>
      </nav>

      {route === "home" && (
      <>
      <header className="hero">
        <p className="eyebrow">ACU campus gigs and services</p>
        <h1>
          Find a student<br />
          who can <span key={verb} className="verb">{VERBS[verb]}</span>.
        </h1>
        <p className="hero-sub">
          The campus noticeboard, rebuilt for your phone. Students post what
          they offer with honest naira prices. You browse, tap, and chat on
          WhatsApp. No middleman, no commission.
        </p>
        <div className="hero-ctas">
          <a className="primary big cta-link" href="#/board">Browse the board</a>
          <button className="big ghost" onClick={openPost}>Post your gig</button>
        </div>
        <p className="hero-note">Numbers stay hidden until a buyer taps chat.</p>
      </header>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          {[0, 1].map((copy) => (
            <span key={copy} className="marquee-set">
              {(categories.length ? categories : ["Design", "Tutoring", "Hair & Beauty", "Repairs"]).map((c) => (
                <span key={c} className="marquee-item">{c} <i>✦</i></span>
              ))}
            </span>
          ))}
        </div>
      </div>

      <section className="stats">
        <div>
          <strong>{listingCount}</strong>
          <span>live listings</span>
        </div>
        <div>
          <strong>{categoryCount}</strong>
          <span>categories</span>
        </div>
        <div>
          <strong>{interestCount}</strong>
          <span>people asked</span>
        </div>
      </section>

      <section className="how" id="how">
        <h2>How it works</h2>
        <div className="steps">
          <article>
            <span className="step-no">01</span>
            <h3>Post or browse</h3>
            <p>Sellers put up a gig with a price in naira. Buyers search the board by skill, category or budget.</p>
          </article>
          <article>
            <span className="step-no">02</span>
            <h3>Chat on WhatsApp</h3>
            <p>Tap Chat and the seller's number is revealed only to you. Agree the details directly, student to student.</p>
          </article>
          <article>
            <span className="step-no">03</span>
            <h3>Meet and pay</h3>
            <p>Meet in a public place on campus and pay after delivery where possible. HustleBoard never holds your money.</p>
          </article>
        </div>
      </section>

      <section className="featured">
        <div className="board-head">
          <h2>Fresh on the board</h2>
          <p>Real gigs from students around campus, newest first.</p>
        </div>
        {listings.length === 0 ? (
          <div className="card empty">
            <strong>The board is open.</strong>
            <p>Be the first name students see. Post your gig in under a minute.</p>
            <button className="primary" onClick={openPost}>Post the first gig</button>
          </div>
        ) : (
          <>
            <main className="grid">
              {listings.slice(0, 3).map((l) => (
                <article key={l.id} className="card listing" data-cat={l.category}>
                  <div className="listing-top">
                    <span className="tag">{l.category}</span>
                    {l.completedJobs > 0 && <span className="badge">✓ {l.completedJobs} done</span>}
                  </div>
                  <h3>{l.title}</h3>
                  <p className="price">{naira(l.price)}</p>
                  <p className="meta">{l.seller}{l.department ? ` · ${l.department}` : ""}{l.level ? `, ${l.level} level` : ""}{l.location ? ` · ${l.location}` : ""}</p>
                </article>
              ))}
            </main>
            <div className="featured-cta">
              <a className="primary big cta-link" href="#/board">See all gigs</a>
            </div>
          </>
        )}
      </section>
      </>
      )}

      {route === "board" && (
      <section className="board">
        <div className="board-head">
          <h2>The board</h2>
          <p>Live gigs from students around campus. Every listing here is real, posted by a student you can chat with.</p>
        </div>
      <div className="toolbar">
        <button className="primary big" onClick={() => setShowForm((s) => !s)}>
          {showForm ? "Close form" : "Post your gig"}
        </button>
      </div>
      <p className="safety">
        Meet in a public place on campus. Pay after delivery where possible.
        HustleBoard does not hold money.
      </p>

      {showForm && (
        <form className="card form" id="post" onSubmit={onSubmit}>
          <h2>Post your gig</h2>
          <div className="form-grid">
            <label>
              What do you offer?
              <input
                required
                maxLength={90}
                placeholder="e.g. Logo and flyer design"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </label>
            <label>
              Category
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Price in naira
              <input
                required
                type="number"
                min={1}
                placeholder="5000"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
            </label>
            <label>
              Your name
              <input
                required
                placeholder="e.g. Ade, 300 level CSC"
                value={form.seller}
                onChange={(e) => setForm({ ...form, seller: e.target.value })}
              />
            </label>
            <label>
              WhatsApp number
              <input
                required
                placeholder="0803 123 4567"
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
              />
            </label>
            <label>
              Location on campus
              <input
                placeholder="e.g. Hostel area, school gate"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </label>
            <label>
              Department (optional)
              <input
                placeholder="e.g. Computer Science"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
              />
            </label>
            <label>
              Level (optional)
              <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
                <option value="">Prefer not to say</option>
                {["100", "200", "300", "400", "500", "600"].map((l) => (
                  <option key={l} value={l}>{l} level</option>
                ))}
              </select>
            </label>
            <label>
              Matric number (optional, private)
              <input
                placeholder="Never shown publicly"
                value={form.matric}
                onChange={(e) => setForm({ ...form, matric: e.target.value })}
              />
            </label>
            <label className="wide">
              Description
              <textarea
                required
                maxLength={400}
                rows={3}
                placeholder="What exactly do you do, how fast, and what should buyers know?"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </label>
          </div>
          <p className="hint">
            Your number stays hidden until a buyer taps Chat. Your matric
            number is never displayed, it only supports an identity-checked
            badge after the admin sees your student ID privately.
          </p>
          <button className="primary" disabled={saving}>
            {saving ? "Posting..." : "Put it on the board"}
          </button>
        </form>
      )}

      <div className="tabs" role="tablist">
        <button className={tab === "gigs" ? "tab active" : "tab"} onClick={() => setTab("gigs")}>
          Gigs on offer
        </button>
        <button className={tab === "needs" ? "tab active" : "tab"} onClick={() => setTab("needs")}>
          I need... {requests.length > 0 && <span className="tab-count">{requests.length}</span>}
        </button>
      </div>

      {tab === "gigs" && (
      <>
      <section className="filters">
        <input
          className="search"
          placeholder="Search braids, logo, tutoring... try: braids under 8k"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="chips">
          <span className="filter-label">Max price</span>
          {[["", "Any"], ["3000", "₦3k"], ["5000", "₦5k"], ["10000", "₦10k"], ["20000", "₦20k"]].map(([value, label]) => (
            <button key={label} className={maxPrice === value ? "chip active" : "chip"} onClick={() => setMaxPrice(value)}>
              {label}
            </button>
          ))}
        </div>
        <div className="chips">
          <button className={!category ? "chip active" : "chip"} onClick={() => setCategory("")}>
            All
          </button>
          {categories.map((c) => (
            <button
              key={c}
              className={category === c ? "chip active" : "chip"}
              onClick={() => setCategory(category === c ? "" : c)}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="chips">
          {[
            ["new", "Newest"],
            ["price-asc", "Price: low to high"],
            ["price-desc", "Price: high to low"],
          ].map(([value, label]) => (
            <button
              key={value}
              className={sort === value ? "chip active" : "chip"}
              onClick={() => setSort(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {notice && (
        <div className="toast success" role="status">
          <span className="toast-icon">✓</span>
          <span>{notice}</span>
          <button className="toast-close" aria-label="Dismiss" onClick={() => setNotice("")}>×</button>
        </div>
      )}
      {error && (
        <div className="toast error-toast" role="alert">
          <span className="toast-icon">!</span>
          <span>{error}</span>
          <button className="toast-retry" onClick={load}>Retry</button>
          <button className="toast-close" aria-label="Dismiss" onClick={() => setError("")}>×</button>
        </div>
      )}

      <main className="grid">
        {apiState === "checking" && listings.length === 0 &&
          [0, 1, 2].map((i) => (
            <div key={i} className="card skeleton" style={{ animationDelay: `${i * 120}ms` }} aria-hidden="true">
              <div className="sk sk-tag" />
              <div className="sk sk-title" />
              <div className="sk sk-price" />
              <div className="sk sk-line" />
              <div className="sk sk-line short" />
              <div className="sk sk-btn" />
            </div>
          ))}
        {listings.map((l, i) => (
          <article
            key={l.id}
            id={`gig-${l.id}`}
            className={highlightId === l.id ? "card listing highlighted" : "card listing"}
            data-cat={l.category}
            style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}
          >
            <div className="listing-top">
              <span className="tag">{l.category}</span>
              {l.completedJobs > 0 && (
                <span className="badge">✓ {l.completedJobs} job{l.completedJobs === 1 ? "" : "s"} done</span>
              )}
            </div>
            <h3>{l.title}</h3>
            <p className="price">{naira(l.price)}</p>
            {(() => {
              const peers = listings.filter((x) => x.category === l.category).map((x) => x.price).sort((a, b) => a - b);
              if (peers.length < 3) return null;
              const lo = peers[Math.floor(peers.length * 0.25)];
              const hi = peers[Math.min(peers.length - 1, Math.floor(peers.length * 0.75))];
              return <p className="fair">Usual range for {l.category}: {naira(lo)} to {naira(hi)}</p>;
            })()}
            {l.rating !== null && (
              <p className="rating">★ {l.rating} · {l.reviewCount} verified review{l.reviewCount === 1 ? "" : "s"}</p>
            )}
            <p>{l.description}</p>
            <p className="meta">
              {l.seller}
              {l.department ? ` · ${l.department}` : ""}
              {l.level ? `, ${l.level} level` : ""}
              {l.location ? ` · ${l.location}` : ""} ·{" "}
              <span key={l.interest} className="asked">{l.interest} asked</span>
            </p>
            {(l.identityVerified || l.matricOnFile) && (
              <p className="trust">
                {l.identityVerified ? "🛡 Identity checked" : "Matric on file"}
              </p>
            )}
            <div className="actions">
              <button className="primary" onClick={() => contact(l)}>
                Chat on WhatsApp
              </button>
              <button className="quiet" onClick={() => share(l)}>
                Share
              </button>
              <button className="quiet" onClick={() => downloadFlyer(l, `${window.location.origin}${window.location.pathname}`)}>
                Status flyer
              </button>
              <button className="quiet" onClick={() => startHandshake(l)}>
                Job done
              </button>
              {manageTokens()[l.id] && (
                <>
                  <button className="quiet" onClick={() => startEdit(l)}>Edit</button>
                  <button className="quiet" onClick={() => copyEditLink(l)}>Copy edit link</button>
                  <button className="danger" onClick={() => remove(l)}>Delete</button>
                </>
              )}
              <button
                className="quiet"
                onClick={() => {
                  setReportingId(reportingId === l.id ? "" : l.id);
                  setReportReason("");
                }}
              >
                Report
              </button>
              {showAdmin && adminKey && (
                <button className="danger" onClick={() => remove(l)}>
                  Remove
                </button>
              )}
            </div>
            {handshake?.listingId === l.id && (
              <div className="handshake-box">
                {handshake.status === "pending" && (
                  <>
                    <p className="report-title">Give {l.seller} this code</p>
                    <p className="handshake-code">{handshake.code}</p>
                    <p>Saved in this browser. When the job is done, give it to the seller to enter. Then you can review.</p>
                    <button className="primary" onClick={checkHandshake}>They entered it, check</button>
                  </>
                )}
                {handshake.status === "confirmed" && (
                  <>
                    <p className="report-title">Handshake confirmed. Rate {l.seller}</p>
                    <div className="chips">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button key={n} className={reviewForm.rating === n ? "chip active" : "chip"}
                          onClick={() => setReviewForm({ ...reviewForm, rating: n })}>
                          {"★".repeat(n)}
                        </button>
                      ))}
                    </div>
                    <textarea rows={2} maxLength={280} placeholder="How was the work?"
                      value={reviewForm.text}
                      onChange={(e) => setReviewForm({ ...reviewForm, text: e.target.value })} />
                    <button className="primary" onClick={() => submitReview(l)}>Post verified review</button>
                  </>
                )}
              </div>
            )}
            {manageTokens()[l.id] && (
              <div className="confirm-row">
                <input inputMode="numeric" maxLength={4} placeholder="Buyer code"
                  value={confirmCode} onChange={(e) => setConfirmCode(e.target.value)} />
                <button className="quiet" onClick={() => confirmHandshake(l)}>Confirm job done</button>
              </div>
            )}
            {l.reviews.length > 0 && (
              <ul className="reviews">
                {l.reviews.slice(0, 3).map((r, i) => (
                  <li key={i}>{"★".repeat(r.rating)} {r.text}</li>
                ))}
              </ul>
            )}
            {reportingId === l.id && (
              <div className="report-box">
                <p className="report-title">What did {l.seller} do?</p>
                <div className="chips">
                  {["Scam or fraud", "Asked for payment, then vanished", "Fake price", "Did not show up", "Harassment", "Other"].map(
                    (chip) => (
                      <button
                        key={chip}
                        type="button"
                        className={reportReason === chip ? "chip active" : "chip"}
                        onClick={() => setReportReason(chip)}
                      >
                        {chip}
                      </button>
                    ),
                  )}
                </div>
                <textarea
                  rows={3}
                  maxLength={300}
                  placeholder="Write what happened. The admin reads this before deciding."
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                />
                <div className="actions">
                  <button className="danger solid" disabled={sendingReport} onClick={() => report(l)}>
                    {sendingReport ? "Sending..." : "Send report"}
                  </button>
                  <button className="quiet" onClick={() => setReportingId("")}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </article>
        ))}
        {!error && apiState !== "checking" && listings.length === 0 && (
          <div className="card empty">
            <strong>The board is open.</strong>
            <p>No gigs here yet. Post yours and be the first name students see.</p>
            <button className="primary" onClick={openPost}>Post the first gig</button>
          </div>
        )}
      </main>
      </>
      )}

      {tab === "needs" && (
        <section className="needs">
          <div className="toolbar">
            <button className="primary big" onClick={() => setShowRequestForm((v) => !v)}>
              {showRequestForm ? "Close form" : "Post what you need"}
            </button>
          </div>
          {showRequestForm && (
            <form className="card form" onSubmit={submitRequest}>
              <h2>I need...</h2>
              <div className="form-grid">
                <label>
                  What do you need?
                  <input required maxLength={90} placeholder="e.g. Need braids by Friday"
                    value={requestForm.title}
                    onChange={(e) => setRequestForm({ ...requestForm, title: e.target.value })} />
                </label>
                <label>
                  Category
                  <select value={requestForm.category}
                    onChange={(e) => setRequestForm({ ...requestForm, category: e.target.value })}>
                    {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label>
                  Budget in naira
                  <input required type="number" min={1} placeholder="7000"
                    value={requestForm.budget}
                    onChange={(e) => setRequestForm({ ...requestForm, budget: e.target.value })} />
                </label>
                <label>
                  Needed within
                  <select value={requestForm.hours}
                    onChange={(e) => setRequestForm({ ...requestForm, hours: e.target.value })}>
                    <option value="6">6 hours</option>
                    <option value="24">24 hours</option>
                    <option value="48">2 days</option>
                    <option value="168">1 week</option>
                  </select>
                </label>
                <label>
                  Your name
                  <input required placeholder="e.g. Ada, 200 level"
                    value={requestForm.buyer}
                    onChange={(e) => setRequestForm({ ...requestForm, buyer: e.target.value })} />
                </label>
                <label>
                  WhatsApp number
                  <input required placeholder="0803 123 4567"
                    value={requestForm.whatsapp}
                    onChange={(e) => setRequestForm({ ...requestForm, whatsapp: e.target.value })} />
                </label>
              </div>
              <p className="hint">Your number stays hidden until a seller taps to chat.</p>
              <button className="primary" disabled={saving}>{saving ? "Posting..." : "Put it on the board"}</button>
            </form>
          )}
          <main className="grid">
            {requests.map((r, i) => {
              const urgent = new Date(r.deadline).getTime() - Date.now() < 24 * 3600_000;
              return (
                <article key={r.id} className="card listing" data-cat={r.category}
                  style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}>
                  <div className="listing-top">
                    <span className="tag">{r.category}</span>
                    {urgent && <span className="urgent">Urgent · {timeLeft(r.deadline)}</span>}
                  </div>
                  <h3>{r.title}</h3>
                  <p className="price">Budget {naira(r.budget)}</p>
                  <p className="meta">{r.buyer} · {timeLeft(r.deadline)} · {r.responses} responded</p>
                  <div className="actions">
                    <button className="primary" onClick={() => contactRequest(r)}>I can do it, chat</button>
                    {manageTokens()[r.id] && (
                      <button className="danger" onClick={async () => {
                        await api.removeRequest(r.id, manageTokens()[r.id]);
                        setNotice("Request removed.");
                        await load();
                      }}>Delete</button>
                    )}
                  </div>
                </article>
              );
            })}
            {requests.length === 0 && (
              <div className="card empty">
                <strong>Nothing needed right now.</strong>
                <p>Need braids, a repair, a tutor? Post it and sellers come to you.</p>
              </div>
            )}
          </main>
        </section>
      )}
      </section>
      )}

      <footer>
        <p>
          Frontend on Vercel · Backend in Docker on Render · CORS allows this
          frontend only
        </p>
        <button className="quiet small" onClick={() => setShowAdmin((s) => !s)}>
          Admin
        </button>
        {showAdmin && (
          <>
            <input
              className="admin-input"
              type="password"
              placeholder="Admin key"
              value={adminKey}
              onChange={(e) => setAdminKey(e.target.value)}
            />
            {adminKey && (
              <button className="quiet small" onClick={loadReports}>
                View reports
              </button>
            )}
            {adminKey && listings.length > 0 && (
              <div className="admin-reports">
                {listings.map((l) => (
                  <article key={l.id}>
                    <strong>{l.title}</strong> by {l.seller}
                    {l.matricOnFile ? " · matric on file" : " · no matric"}
                    {l.identityVerified ? " · identity checked" : ""}
                    <div>
                      <button className="quiet small" onClick={async () => {
                        try {
                          await api.adminVerify(l.id, adminKey, !l.identityVerified);
                          setNotice(l.identityVerified ? "Identity badge removed." : "Identity checked badge added.");
                          load();
                        } catch { setError("Verify failed. Check the admin key."); }
                      }}>
                        {l.identityVerified ? "Remove badge" : "Mark identity checked"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {adminReports !== null &&
              (adminReports.length === 0 ? (
                <p>No reports yet.</p>
              ) : (
                <div className="admin-reports">
                  {adminReports.map((r) => (
                    <article key={r.id}>
                      <strong>{r.title}</strong> by {r.seller} · {r.reports} report{r.reports === 1 ? "" : "s"}
                      <ul>
                        {r.reportDetails.map((d, i) => (
                          <li key={i}>
                            {d.reason} <span>({new Date(d.at).toLocaleString()})</span>
                          </li>
                        ))}
                      </ul>
                    </article>
                  ))}
                </div>
              ))}
          </>
        )}
      </footer>
    </div>
  );
}
