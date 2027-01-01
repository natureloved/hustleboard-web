import { useCallback, useEffect, useState } from "react";
import { api, type Listing } from "./api";

type ApiState = "checking" | "online" | "offline";

const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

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
    try {
      await api.report(listing.id);
      setNotice("Reported. Thanks, the admin will take a look.");
    } catch {
      setError("Could not send that report. Try again in a moment.");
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

  return (
    <div className="page">
      <header className="header">
        <div>
          <p className="eyebrow">ACU campus gigs and services</p>
          <h1>
            Hustle<span>Board</span>
          </h1>
          <p className="tagline">Find a student who can do it.</p>
        </div>
        <div className={`api-pill ${apiState}`}>
          <span className="dot" />
          {apiState === "online"
            ? "Backend connected"
            : apiState === "checking"
              ? "Checking backend..."
              : "Backend unreachable"}
        </div>
      </header>

      <section className="stats">
        <div>
          <strong>{listings.length}</strong>
          <span>live listings</span>
        </div>
        <div>
          <strong>{categories.length}</strong>
          <span>categories</span>
        </div>
        <div>
          <strong>{totalInterest}</strong>
          <span>people asked</span>
        </div>
      </section>

      <div className="toolbar">
        <button className="primary big" onClick={() => setShowForm((s) => !s)}>
          {showForm ? "Close form" : "Post your gig"}
        </button>
        <p className="safety">
          Meet in a public place on campus. Pay after delivery where possible.
          HustleBoard does not hold money.
        </p>
      </div>

      {showForm && (
        <form className="card form" onSubmit={onSubmit}>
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

      {notice && <div className="card notice">{notice}</div>}
      {error && (
        <div className="card error">
          <p>{error}</p>
          <button onClick={load}>Retry</button>
        </div>
      )}

      <main className="grid">
        {listings.map((l) => (
          <article key={l.id} className="card listing">
            <div className="listing-top">
              <span className="tag">{l.category}</span>
              {l.demo && <span className="demo">Demo</span>}
            </div>
            <h3>{l.title}</h3>
            <p className="price">{naira(l.price)}</p>
            <p>{l.description}</p>
            <p className="meta">
              {l.seller}
              {l.location ? ` · ${l.location}` : ""} · {l.interest} asked
            </p>
            <div className="actions">
              <button className="primary" onClick={() => contact(l)}>
                Chat on WhatsApp
              </button>
              <button className="quiet" onClick={() => report(l)}>
                Report
              </button>
              {showAdmin && adminKey && (
                <button className="danger" onClick={() => remove(l)}>
                  Remove
                </button>
              )}
            </div>
          </article>
        ))}
        {!error && listings.length === 0 && (
          <div className="card empty">
            Nothing here yet. Be the first to post a gig in this category.
          </div>
        )}
      </main>

      <footer>
        <p>
          Frontend on Vercel · Backend in Docker on Render · CORS allows this
          frontend only
        </p>
        <button className="quiet small" onClick={() => setShowAdmin((s) => !s)}>
          Admin
        </button>
        {showAdmin && (
          <input
            className="admin-input"
            type="password"
            placeholder="Admin key"
            value={adminKey}
            onChange={(e) => setAdminKey(e.target.value)}
          />
        )}
      </footer>
    </div>
  );
}
