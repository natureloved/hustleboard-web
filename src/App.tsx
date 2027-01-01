import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Listing } from "./api";

type ApiState = "checking" | "online" | "offline";

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

const VERBS = ["do it", "design it", "braid it", "tutor it", "fix it", "print it", "shoot it"];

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
  });

  const load = useCallback(async () => {
    try {
      const [health, cats, data] = await Promise.all([
        api.health(),
        api.categories(),
        api.list({ search, category, sort }),
      ]);
      setApiState(health.status === "ok" ? "online" : "offline");
      setCategories(cats.categories);
      setListings(data.listings);
      setError("");
    } catch {
      // Render's free tier sleeps when idle; the first request can take a
      // while or fail while the container wakes. Say so, offer a retry.
      setApiState("offline");
      setError(
        "Can't reach the backend yet. On Render's free tier it sleeps when idle, so give it a few seconds and retry.",
      );
    }
  }, [search, category, sort]);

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
  const listingCount = useCountUp(listings.length);
  const categoryCount = useCountUp(categories.length);
  const interestCount = useCountUp(totalInterest);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      await api.create({ ...form, price: Number(form.price) });
      setForm({ title: "", category: "Design", price: "", description: "", seller: "", whatsapp: "", location: "" });
      setShowForm(false);
      setSearch("");
      setCategory("");
      setSort("new");
      setNotice("Your gig is live on the board.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post that gig.");
    } finally {
      setSaving(false);
    }
  }

  async function contact(listing: Listing) {
    setNotice("");
    try {
      const result = await api.contact(listing.id);
      setListings((ls) =>
        ls.map((l) => (l.id === listing.id ? { ...l, interest: result.interest } : l)),
      );
      if (result.demo) {
        setNotice(result.message ?? "This is a demo listing.");
      } else if (result.whatsappUrl) {
        window.open(result.whatsappUrl, "_blank", "noreferrer");
      }
    } catch {
      setError("Could not reach the seller right now. Try again in a moment.");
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
      await api.remove(listing.id, adminKey);
      setListings((ls) => ls.filter((l) => l.id !== listing.id));
      setNotice("Listing removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove that listing.");
    }
  }

  // Deep link: ?gig=<id> scrolls to and highlights that listing.
  useEffect(() => {
    const gig = new URLSearchParams(window.location.search).get("gig");
    if (!gig || listings.length === 0) return;
    const el = document.getElementById(`gig-${gig}`);
    if (el) {
      setHighlightId(gig);
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      const t = setTimeout(() => setHighlightId(""), 3500);
      return () => clearTimeout(t);
    }
  }, [listings]);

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
    setShowForm(true);
    requestAnimationFrame(() =>
      document.getElementById("post")?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };

  return (
    <div className="page">
      <nav className="nav">
        <a className="logo" href="#top">Hustle<span>Board</span></a>
        <div className="nav-links">
          <a href="#board">The board</a>
          <a href="#how">How it works</a>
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

      <header className="hero" id="top">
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
          <a className="primary big cta-link" href="#board">Browse the board</a>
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

      <section className="board" id="board">
        <div className="board-head">
          <h2>The board</h2>
          <p>Live gigs from students around campus. Demo listings are marked while the board fills up.</p>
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
            Your number stays hidden. It is only revealed when a buyer taps
            Chat on WhatsApp.
          </p>
          <button className="primary" disabled={saving}>
            {saving ? "Posting..." : "Put it on the board"}
          </button>
        </form>
      )}

      <section className="filters">
        <input
          className="search"
          placeholder="Search design, tutoring, braids, repairs..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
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

      {notice && <div className="toast" role="status">{notice}</div>}
      {error && (
        <div className="card error">
          <p>{error}</p>
          <button onClick={load}>Retry</button>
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
              {l.demo && <span className="demo">Demo</span>}
            </div>
            <h3>{l.title}</h3>
            <p className="price">{naira(l.price)}</p>
            <p>{l.description}</p>
            <p className="meta">
              {l.seller}
              {l.location ? ` · ${l.location}` : ""} ·{" "}
              <span key={l.interest} className="asked">{l.interest} asked</span>
            </p>
            <div className="actions">
              <button className="primary" onClick={() => contact(l)}>
                Chat on WhatsApp
              </button>
              <button className="quiet" onClick={() => share(l)}>
                Share
              </button>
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
            Nothing here yet. Be the first to post a gig in this category.
          </div>
        )}
      </main>
      </section>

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
