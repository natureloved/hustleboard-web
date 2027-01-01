import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api, sessionToken, type GigRequest, type Listing, type SellerUser } from "./api";
import { downloadFlyer } from "./flyer";
import { Logo, Mark } from "./Logo";
import { Note, NoteFace, Stars, naira, noteStyle } from "./Note";

type ApiState = "checking" | "online" | "offline";

// The headline verb and the note beside it change together, so the hero
// always shows a real gig that matches the words.
const VERBS = [
  { verb: "braid it", category: "Hair & Beauty" },
  { verb: "design it", category: "Design" },
  { verb: "fix it", category: "Repairs" },
  { verb: "tutor it", category: "Tutoring" },
  { verb: "print it", category: "Typing & Printing" },
  { verb: "shoot it", category: "Photography" },
];

const REPORT_REASONS = [
  "Scam or fraud", "Asked for payment, then vanished", "Fake price", "Did not show up", "Harassment", "Other",
];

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

const EMPTY_FORM = {
  title: "", category: "Design", price: "", description: "", seller: "",
  whatsapp: "", location: "", department: "", level: "", matric: "",
};
const EMPTY_NEED = { title: "", category: "Hair & Beauty", budget: "", buyer: "", whatsapp: "", hours: "48" };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function useReducedMotion() {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/** Usual price range for a category, once at least three gigs can be compared. */
function fairRange(listings: Listing[], category: string): string {
  const peers = listings.filter((x) => x.category === category).map((x) => x.price).sort((a, b) => a - b);
  if (peers.length < 3) return "";
  const lo = peers[Math.floor(peers.length * 0.25)];
  const hi = peers[Math.min(peers.length - 1, Math.floor(peers.length * 0.75))];
  return `Usual range: ${naira(lo)} to ${naira(hi)}`;
}

/** The slip you tear off: a WhatsApp link, plus the handshake code for gigs. */
interface Slip { title: string; who: string; whatsappUrl: string; listing?: Listing; }

export default function App() {
  const reduced = useReducedMotion();
  const [featured, setFeatured] = useState<Listing[]>([]);
  const [settled, setSettled] = useState(false);
  const [pinnedId, setPinnedId] = useState("");
  const [tearingId, setTearingId] = useState("");
  const [asked, setAsked] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("hb-asked") ?? "[]"); } catch { return []; }
  });
  const [slip, setSlip] = useState<Slip | null>(null);
  const [slipNote, setSlipNote] = useState("");
  const slipRef = useRef<HTMLDialogElement>(null);
  const shown = useRef<Listing[]>([]);
  const linkedGigDone = useRef(false);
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
  const [adminKey, setAdminKey] = useState(() => sessionStorage.getItem("hb-admin") ?? "");
  const [user, setUser] = useState<SellerUser | null>(null);
  const [myIds, setMyIds] = useState<string[]>([]);
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const promptBtnRef = useRef<HTMLDivElement>(null);
  const [showSignInPrompt, setShowSignInPrompt] = useState(false);

  // Restore seller session, and claim any gigs this browser holds tokens for.
  useEffect(() => {
    if (!sessionToken()) return;
    api.me().then(async (me) => {
      setUser(me.user);
      setMyIds(me.myListings);
      for (const [id, token] of Object.entries(manageTokens())) {
        if (!me.myListings.includes(id)) await api.claim(id, token).catch(() => {});
      }
    }).catch(() => localStorage.removeItem("hb-session"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signOut = () => {
    localStorage.removeItem("hb-session");
    setUser(null);
    setMyIds([]);
    setNotice("Signed out. Your gigs stay on the board.");
  };

  // Google Identity Services button, only when a client ID is configured.
  useEffect(() => {
    // OAuth client IDs are public by design; env can override this default.
    const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)
      ?? "875176302682-iklfk44l67u4ae43n1f5ste3citqmb8h.apps.googleusercontent.com";
    if (!clientId || user || !googleBtnRef.current) return;
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      const google = (window as unknown as { google?: { accounts: { id: {
        initialize: (o: object) => void;
        renderButton: (el: HTMLElement, o: object) => void;
      } } } }).google;
      if (!google || !googleBtnRef.current) return;
      google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response: { credential: string }) => {
          try {
            const result = await api.googleSignIn(response.credential);
            localStorage.setItem("hb-session", result.token);
            setUser(result.user);
            api.me().then((me) => setMyIds(me.myListings)).catch(() => {});
            for (const [id, token] of Object.entries(manageTokens())) {
              await api.claim(id, token).catch(() => {});
            }
            const wasPrompt = showSignInPrompt;
            setShowSignInPrompt(false);
            if (wasPrompt) setTimeout(() => { setTab("gigs"); setShowForm(true); goBoard(); setTimeout(() => scrollToId("post"), 80); }, 50);
            setNotice(`Welcome, ${result.user.name.split(" ")[0] || "seller"}. Your gigs are attached to your account.`);
            load();
          } catch {
            setError("Google sign-in failed. Try again.");
          }
        },
      });
      google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "outline", size: "medium", text: "signin_with", shape: "pill",
      });
      if (promptBtnRef.current) {
        google.accounts.id.renderButton(promptBtnRef.current, {
          theme: "filled_green", size: "large", text: "continue_with", shape: "pill", width: 280,
        });
      }
    };
    document.head.appendChild(script);
    return () => { script.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, showSignInPrompt]);
  const [reportingId, setReportingId] = useState("");
  const [reportReason, setReportReason] = useState("");
  const [sendingReport, setSendingReport] = useState(false);
  const [highlightId, setHighlightId] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [tab, setTab] = useState<"gigs" | "needs">("gigs");
  // Two pages, hash-routed so Vercel needs no rewrites:
  // #/ is the homepage, #/board is the dashboard.
  const routeFromHash = (): "home" | "board" | "me" =>
    window.location.hash.startsWith("#/board") ? "board"
    : window.location.hash.startsWith("#/me") ? "me" : "home";
  const [route, setRoute] = useState<"home" | "board" | "me">(routeFromHash());
  useEffect(() => {
    const onHash = () => {
      setRoute(routeFromHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const goBoard = () => { window.location.hash = "#/board"; };
  // Scroll reveal: sections and cards rise in once, staggered by CSS.
  useEffect(() => {
    const els = document.querySelectorAll(".reveal:not(.in)");
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
      }),
      { threshold: 0.12 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  });
  const [requests, setRequests] = useState<GigRequest[]>([]);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [requestForm, setRequestForm] = useState(EMPTY_NEED);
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
  // Admin panel is unlisted: it opens only via the #/admin address.
  const [showAdmin, setShowAdmin] = useState(window.location.hash === "#/admin");
  useEffect(() => {
    const onHash = () => setShowAdmin(window.location.hash === "#/admin");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const [form, setForm] = useState(EMPTY_FORM);

  // Notes glide to their new place when the filter, search or sort changes.
  const showListings = useCallback((next: Listing[]) => {
    const before = shown.current.map((l) => l.id).join();
    const changed = before !== "" && before !== next.map((l) => l.id).join();
    shown.current = next;
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (changed && !reduced && doc.startViewTransition) {
      doc.startViewTransition(() => flushSync(() => setListings(next)));
    } else {
      setListings(next);
    }
  }, [reduced]);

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
      if (!search && !category && !maxPrice && sort === "new") setFeatured(data.listings);
      showListings(data.listings);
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
  }, [search, category, sort, maxPrice, showListings]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  // Notes drop in one by one on the first load only.
  useEffect(() => {
    if (apiState !== "online" || settled) return;
    const id = setTimeout(() => setSettled(true), 1400);
    return () => clearTimeout(id);
  }, [apiState, settled]);

  useEffect(() => {
    if (slip && !slipRef.current?.open) slipRef.current?.showModal();
  }, [slip]);

  // Hero: cycle through every verb. When a category has a gig, its note
  // hangs beside the verb; when it does not, the note invites the first post.
  const pairs = VERBS.map((v) => ({
    ...v,
    listing: featured.find((l) => l.category === v.category) ?? null,
  }));
  const [turn, setTurn] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovering, setHovering] = useState(false);
  const current = pairs.length ? pairs[turn % pairs.length] : null;
  useEffect(() => {
    if (route !== "home" || paused || hovering || reduced || pairs.length < 2) return;
    const id = setInterval(() => setTurn((t) => t + 1), 3600);
    return () => clearInterval(id);
  }, [route, paused, hovering, reduced, pairs.length]);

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
  const scrollToId = (id: string) =>
    setTimeout(() =>
      document.getElementById(id)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" }), 60);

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
        setPinnedId(created.id);
        setNotice("Pinned. Your gig is live on the board. This browser can edit or delete it anytime."); api.me().then((me) => setMyIds(me.myListings)).catch(() => {});
      }
      setForm(EMPTY_FORM);
      setShowForm(false);
      setSearch("");
      setCategory("");
      setMaxPrice("");
      setSort("new");
      await load();
      scrollToId("notes");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post that gig.");
    } finally {
      setSaving(false);
    }
  }

  async function contact(listing: Listing) {
    setNotice("");
    const first = !asked.includes(listing.id);
    if (first) setTearingId(listing.id);
    try {
      const [result] = await Promise.all([api.contact(listing.id), wait(first && !reduced ? 480 : 0)]);
      const update = (ls: Listing[]) =>
        ls.map((l) => (l.id === listing.id ? { ...l, interest: result.interest } : l));
      shown.current = update(shown.current);
      setListings(update);
      if (first) {
        setAsked((ids) => [...ids, listing.id]);
        try { localStorage.setItem("hb-asked", JSON.stringify([...asked, listing.id])); } catch { /* just not remembered */ }
      }
      setHandshake(null);
      // WhatsApp opens from a real link on the slip, so no popup to block,
      // and the buyer sees the handshake code before leaving the page.
      setSlip({ title: `${listing.title}, ${naira(listing.price)}`, who: listing.seller, whatsappUrl: result.whatsappUrl, listing });
      await openHandshake(listing);
    } catch {
      setError("Could not reach the seller right now. Try again in a moment.");
    } finally {
      setTearingId("");
    }
  }

  const closeSlip = () => slipRef.current?.close();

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
    try {
      const result = await api.requestContact(request.id);
      setRequests((rs) => rs.map((r) => (r.id === request.id ? { ...r, responses: result.responses } : r)));
      setHandshake(null);
      setSlip({ title: `${request.title}, budget ${naira(request.budget)}`, who: request.buyer, whatsappUrl: result.whatsappUrl });
    } catch {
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
      setRequestForm(EMPTY_NEED);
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
    setTab("gigs");
    if (route !== "board") goBoard();
    setTimeout(() => scrollToId("post"), 60);
    setNotice("Editing your gig. Re-enter your WhatsApp number to save.");
  }

  /** Reuse this browser's code for the gig if it is still valid, else make one. */
  async function openHandshake(listing: Listing) {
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
      setHandshake({ listingId: listing.id, code: "", status: "failed" });
    }
  }

  async function startHandshake(listing: Listing) {
    setHandshake(null);
    setSlip({ title: `${listing.title}, ${naira(listing.price)}`, who: listing.seller, whatsappUrl: "", listing });
    await openHandshake(listing);
  }

  async function checkHandshake() {
    if (!handshake) return;
    setSlipNote("");
    try {
      const result = await api.handshakeStatus(handshake.code);
      setHandshake({ ...handshake, status: result.status });
      if (result.status === "pending") setSlipNote("Not confirmed yet. Give the seller the code to enter.");
    } catch {
      setSlipNote("Could not check that code. Try again in a moment.");
    }
  }

  async function confirmHandshake(listing: Listing) {
    try {
      const result = await api.confirmHandshake(listing.id, confirmCode.trim(), manageTokens()[listing.id]);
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
      closeSlip();
      setReviewForm({ rating: 5, text: "" });
      setNotice("Review posted. Thanks for keeping the board honest.");
      await load();
    } catch (err) {
      setSlipNote(err instanceof Error ? err.message : "Could not post that review.");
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
      showListings(shown.current.filter((l) => l.id !== listing.id));
      setFeatured((ls) => ls.filter((l) => l.id !== listing.id));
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
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}#/board`);
      setRoute("board");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const storedCodes = (): Record<string, string> => {
    try { return JSON.parse(localStorage.getItem("hb-handshakes") ?? "{}"); } catch { return {}; }
  };

  // Deep link: ?gig=<id> scrolls to and highlights that listing.
  useEffect(() => {
    const gig = new URLSearchParams(window.location.search).get("gig");
    if (!gig || listings.length === 0 || linkedGigDone.current) return;
    if (route !== "board") { goBoard(); return; }
    const el = document.getElementById(`gig-${gig}`);
    if (el) {
      linkedGigDone.current = true;
      showGig(gig);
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

  /** Go to one note on the board and light it up for a moment. */
  function showGig(id: string) {
    setTab("gigs");
    if (route !== "board") goBoard();
    setHighlightId(id);
    setTimeout(() =>
      document.getElementById(`gig-${id}`)?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" }), 80);
    setTimeout(() => setHighlightId(""), 3500);
  }

  const openPost = () => {
    if (!user) {
      setShowSignInPrompt(true);
      return;
    }
    if (category && !editingId) setForm((f) => ({ ...f, category }));
    setTab("gigs");
    setShowForm(true);
    if (route !== "board") goBoard();
    scrollToId("post");
  };

  const closeForm = () => {
    setShowForm(false);
    if (editingId) {
      setEditingId("");
      setForm(EMPTY_FORM);
    }
  };

  const field = (name: keyof typeof EMPTY_FORM) => ({
    value: form[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [name]: e.target.value }),
  });
  const needField = (name: keyof typeof EMPTY_NEED) => ({
    value: requestForm[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setRequestForm({ ...requestForm, [name]: e.target.value }),
  });
  const tokens = manageTokens();
  const offlineBoard = apiState === "offline" && listings.length === 0;

  return (
    <>
      <nav className="nav">
        <div className="wrap nav-row">
          <a className="logo" href="#/" aria-label="HustleBoard, home"><Logo /></a>
          <div className="nav-links">
            <a href="#/" aria-current={route === "home" ? "page" : undefined}>Home</a>
            <a href="#/board" aria-current={route === "board" ? "page" : undefined}>The board</a>
            {user && <a href="#/me" aria-current={route === "me" ? "page" : undefined}>My gigs</a>}
          </div>
          {apiState !== "online" && (
            <div className={`api-pill ${apiState}`}>
              <span className="dot" />
              {apiState === "checking" ? "Waking the board..." : "Board unreachable"}
            </div>
          )}
          {user ? (
            <span className="user-chip">
              {user.picture && <img src={user.picture} alt="" referrerPolicy="no-referrer" />}
              <span>{user.name.split(" ")[0] || user.email}</span>
              <button className="quiet nav-signout" onClick={signOut}>Sign out</button>
            </span>
          ) : (
            <div ref={googleBtnRef} className="google-btn" />
          )}
          <button className="primary nav-cta" onClick={openPost}>Post your gig</button>
        </div>
      </nav>

      {route === "home" && (
        <>
          <header className="hero wrap">
            <div>
              <h1>
                Find a student<br />
                who can{" "}
                <span className="verb-line">
                  <span key={current?.verb ?? "do it"} className="verb" aria-label={current?.verb ?? "do it"}>
                    {(current?.verb ?? "do it").split("").map((ch, i) => (
                      <span key={i} className="verb-ch" style={{ animationDelay: `${i * 45}ms` }} aria-hidden="true">{ch === " " ? "\u00A0" : ch}</span>
                    ))}
                  </span>.
                </span>
              </h1>
              <p className="hero-sub">
                Find who can do it, chat on WhatsApp, and agree directly.
                No commission, and numbers stay hidden until you tap.
              </p>
              <div className="hero-ctas">
                <a className="primary cta-link" href="#/board">Browse the board</a>
                <button className="ghost" onClick={openPost}>Post your gig</button>
              </div>
            </div>
            <div
              className="hero-note"
              onMouseEnter={() => setHovering(true)}
              onMouseLeave={(e) => { setHovering(false); e.currentTarget.style.setProperty("--tilt-x", "0deg"); e.currentTarget.style.setProperty("--tilt-y", "0deg"); }}
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const x = (e.clientX - r.left) / r.width - 0.5;
                const y = (e.clientY - r.top) / r.height - 0.5;
                e.currentTarget.style.setProperty("--tilt-y", `${(x * 14).toFixed(2)}deg`);
                e.currentTarget.style.setProperty("--tilt-x", `${(-y * 12).toFixed(2)}deg`);
              }}
            >
              {current ? (
                <>
                  {current.listing ? (
                    <button
                      key={current.category}
                      className="note hanging"
                      data-cat={current.category}
                      onClick={() => showGig(current.listing!.id)}
                    >
                      <NoteFace listing={current.listing}>
                        <span className="see-more">See this gig</span>
                      </NoteFace>
                    </button>
                  ) : apiState !== "online" ? (
                    <div className="note hanging invite"><strong>Waking the board...</strong><span>Real gigs are loading.</span></div>
                  ) : (
                    <button
                      key={current.category}
                      className="note hanging invite"
                      data-cat={current.category}
                      onClick={openPost}
                    >
                      <span className="tag">{current.category}</span>
                      <strong>No {current.category} gig yet.</strong>
                      <span>Be the first name students see here.</span>
                      <span className="see-more">Post your gig</span>
                    </button>
                  )}
                  {!reduced && pairs.length > 1 && (
                    <button className="pause" onClick={() => setPaused((p) => !p)}>
                      {paused ? "Play" : "Pause"}
                    </button>
                  )}
                </>
              ) : (
                <Mark state={apiState === "checking" ? "gripping" : "locked"} size={220} />
              )}
            </div>
          </header>

          <div className="marquee" aria-hidden="true">
            <div className="marquee-track">
              {[0, 1].map((n) => (
                <span key={n}>Braids ✦ Design ✦ Repairs ✦ Tutoring ✦ Printing ✦ Photography ✦ Food ✦ No commission ✦ Numbers hidden until you tap ✦&nbsp;</span>
              ))}
            </div>
          </div>

          <section className="board">
            <div className="wrap">
              <div className="board-head reveal">
                <div>
                  <h2>Fresh on the board</h2>
                  <p>Real gigs from students around campus, newest first.</p>
                </div>
                {featured.length > 0 && <a className="sun cta-link" href="#/board">See all gigs</a>}
              </div>
              <div className={`notes featured${settled ? "" : " first-load"}`}>
                {apiState === "checking" && <Waking />}
                {offlineBoard && <Offline onRetry={load} />}
                {featured.slice(0, 3).map((l, i) => (
                  <button
                    key={l.id}
                    className="note"
                    data-cat={l.category}
                    style={noteStyle(l.id, i)}
                    onClick={() => showGig(l.id)}
                  >
                    <NoteFace listing={l}><span className="see-more">See this gig</span></NoteFace>
                  </button>
                ))}
                {apiState === "online" && featured.length === 0 && (
                  <button className="empty" onClick={openPost}>
                    <strong>The board is open</strong>
                    <span>Be the first name students see. Pin your gig in under a minute.</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          <section className="how wrap" id="how">
            <h2>How it works</h2>
            <div className="steps reveal">
              <article>
                <div className="step-top"><Mark state="open" size={46} /><span className="step-num">1</span></div>
                <h3>Post or browse</h3>
                <p>Sellers pin a gig with a price in naira. Buyers search by skill, category or budget.</p>
              </article>
              <article>
                <div className="step-top"><Mark state="near" size={46} /><span className="step-num">2</span></div>
                <h3>Chat on WhatsApp</h3>
                <p>Tear off a slip to get the seller's WhatsApp and your own 4-digit handshake code.</p>
              </article>
              <article>
                <div className="step-top"><Mark state="locked" size={46} /><span className="step-num">3</span></div>
                <h3>Meet, pay, shake on it</h3>
                <p>Meet in public and pay after delivery where possible. Give the seller your code, then leave a verified review.</p>
              </article>
            </div>
          </section>
        </>
      )}

      {route === "board" && (
        <section className="board">
          <div className="wrap">
            <div className="board-head reveal">
              <div>
                <h1 className="board-title">The board</h1>
                <p>Every note here is real, pinned by a student you can chat with. Meet in public, pay after delivery where possible.</p>
              </div>
              {tab === "gigs" ? (
                <button className="sun" onClick={() => (showForm ? closeForm() : openPost())}>
                  {showForm ? "Close form" : "Post your gig"}
                </button>
              ) : (
                <button className="sun" onClick={() => setShowRequestForm((v) => !v)}>
                  {showRequestForm ? "Close form" : "Post what you need"}
                </button>
              )}
            </div>

            <div className="tabs">
              <button aria-pressed={tab === "gigs"} onClick={() => setTab("gigs")}>Gigs on offer</button>
              <button aria-pressed={tab === "needs"} onClick={() => setTab("needs")}>
                I need...{requests.length > 0 && <span className="tab-count">{requests.length}</span>}
              </button>
            </div>

            {tab === "gigs" && showForm && (
              <div className="post-area" id="post">
                <form className="form" onSubmit={onSubmit}>
                  <h2>{editingId ? "Edit your note" : "Write your note"}</h2>
                  <div className="form-grid">
                    <label>
                      What do you offer?
                      <input required maxLength={90} placeholder="e.g. Logo and flyer design" {...field("title")} />
                    </label>
                    <label>
                      Category
                      <select {...field("category")}>
                        {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </label>
                    <label>
                      Price in naira
                      <input required type="number" inputMode="numeric" min={1} placeholder="5000" {...field("price")} />
                    </label>
                    <label>
                      Your name
                      <input required placeholder="e.g. Ade" {...field("seller")} />
                    </label>
                    <label>
                      WhatsApp number
                      <input required type="tel" placeholder="0803 123 4567" {...field("whatsapp")} />
                    </label>
                    <label>
                      Location on campus
                      <input placeholder="e.g. Hostel area, school gate" {...field("location")} />
                    </label>
                    <label>
                      Department (optional)
                      <input placeholder="e.g. Computer Science" {...field("department")} />
                    </label>
                    <label>
                      Level (optional)
                      <select {...field("level")}>
                        <option value="">Prefer not to say</option>
                        {["100", "200", "300", "400", "500", "600"].map((l) => (
                          <option key={l} value={l}>{l} level</option>
                        ))}
                      </select>
                    </label>
                    <label className="wide">
                      Description
                      <textarea
                        required
                        maxLength={400}
                        rows={3}
                        placeholder="What exactly do you do, how fast, and what should buyers know?"
                        {...field("description")}
                      />
                    </label>
                    <label className="wide">
                      Matric number (optional, private)
                      <input placeholder="Never shown publicly" {...field("matric")} />
                    </label>
                  </div>
                  <p className="hint">
                    Your number stays hidden until a buyer taps Chat. Your matric
                    number is never displayed, it only supports an identity-checked
                    badge after the admin sees your student ID privately.
                  </p>
                  <button className="primary" disabled={saving}>
                    {saving ? "Saving..." : editingId ? "Save changes" : "Pin it to the board"}
                  </button>
                </form>
                <div className="preview" aria-hidden="true">
                  <div className="note" data-cat={form.category}>
                    <NoteFace
                      listing={{
                        title: form.title || "Your gig title",
                        category: form.category,
                        price: Number(form.price) || 0,
                        description: form.description || "Your description shows here as you type.",
                        seller: form.seller || "Your name",
                        location: form.location,
                        department: form.department,
                        level: form.level,
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            {tab === "gigs" && (
              <>
                <div className="filters">
                  <div className="filter-row">
                    <input
                      className="search"
                      type="search"
                      aria-label="Search gigs"
                      placeholder="Try: braids under 8k"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                    <select aria-label="Maximum price" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)}>
                      <option value="">Any price</option>
                      <option value="3000">Up to ₦3k</option>
                      <option value="5000">Up to ₦5k</option>
                      <option value="10000">Up to ₦10k</option>
                      <option value="20000">Up to ₦20k</option>
                    </select>
                    <select aria-label="Sort gigs" value={sort} onChange={(e) => setSort(e.target.value)}>
                      <option value="new">Newest</option>
                      <option value="price-asc">Price: low to high</option>
                      <option value="price-desc">Price: high to low</option>
                    </select>
                  </div>
                  <div className="chips scroller">
                    {["", ...categories].map((c) => (
                      <button
                        key={c || "all"}
                        className={category === c ? "chip active" : "chip"}
                        aria-pressed={category === c}
                        onClick={() => setCategory(category === c ? "" : c)}
                      >
                        {c || "All"}
                      </button>
                    ))}
                  </div>
                </div>

                <main className={`notes${settled ? "" : " first-load"}`} id="notes">
                  {apiState === "checking" && <Waking />}
                  {offlineBoard && <Offline onRetry={load} />}
                  {listings.map((l, i) => (
                    <Note
                      key={l.id}
                      listing={l}
                      index={i}
                      fair={fairRange(listings, l.category)}
                      asked={asked.includes(l.id)}
                      tearing={tearingId === l.id}
                      justPinned={pinnedId === l.id}
                      highlighted={highlightId === l.id}
                      reporting={reportingId === l.id}
                      onChat={() => contact(l)}
                    >
                      <div className="note-links">
                        <button onClick={() => share(l)}>Share</button>
                        <button onClick={() => downloadFlyer(l, `${window.location.origin}${window.location.pathname}`)}>
                          Status flyer
                        </button>
                        <button onClick={() => startHandshake(l)}>Job done</button>
                        <button
                          aria-expanded={reportingId === l.id}
                          onClick={() => {
                            setReportingId(reportingId === l.id ? "" : l.id);
                            setReportReason("");
                          }}
                        >
                          Report
                        </button>
                      </div>

                      {(tokens[l.id] || myIds.includes(l.id)) && (
                        <div className="owner-box">
                          <strong>Your gig</strong>
                          <div className="confirm-row">
                            <input
                              inputMode="numeric"
                              maxLength={4}
                              aria-label="Buyer's 4-digit code"
                              placeholder="Buyer code"
                              value={confirmCode}
                              onChange={(e) => setConfirmCode(e.target.value)}
                            />
                            <button className="primary" onClick={() => confirmHandshake(l)}>Confirm job</button>
                          </div>
                          <div className="note-links">
                            <button onClick={() => startEdit(l)}>Edit</button>
                            <button onClick={() => copyEditLink(l)}>Copy edit link</button>
                            <button className="danger" onClick={() => remove(l)}>Delete</button>
                          </div>
                        </div>
                      )}

                      {adminKey && !tokens[l.id] && !myIds.includes(l.id) && (
                        <button className="danger" onClick={() => remove(l)}>Remove</button>
                      )}

                      {l.reviews.length > 0 && (
                        <ul className="reviews">
                          {l.reviews.slice(0, 3).map((r, n) => (
                            <li key={n}><Stars n={r.rating} /> {r.text}</li>
                          ))}
                        </ul>
                      )}

                      {reportingId === l.id && (
                        <div className="report-box">
                          <p className="report-title">What did {l.seller} do?</p>
                          <div className="chips">
                            {REPORT_REASONS.map((chip) => (
                              <button
                                key={chip}
                                type="button"
                                className={reportReason === chip ? "chip active" : "chip"}
                                onClick={() => setReportReason(chip)}
                              >
                                {chip}
                              </button>
                            ))}
                          </div>
                          <textarea
                            rows={3}
                            maxLength={300}
                            aria-label="What happened"
                            placeholder="Write what happened. The admin reads this before deciding."
                            value={reportReason}
                            onChange={(e) => setReportReason(e.target.value)}
                          />
                          <div className="actions">
                            <button className="danger solid" disabled={sendingReport} onClick={() => report(l)}>
                              {sendingReport ? "Sending..." : "Send report"}
                            </button>
                            <button onClick={() => setReportingId("")}>Cancel</button>
                          </div>
                        </div>
                      )}
                    </Note>
                  ))}
                  {apiState === "online" && listings.length === 0 && (
                    <button className="empty" onClick={openPost}>
                      <strong>Nothing pinned here yet</strong>
                      <span>Post yours and be the first name students see.</span>
                    </button>
                  )}
                </main>
              </>
            )}

            {tab === "needs" && (
              <>
                {showRequestForm && (
                  <form className="form need-form" onSubmit={submitRequest}>
                    <h2>I need...</h2>
                    <div className="form-grid">
                      <label>
                        What do you need?
                        <input required maxLength={90} placeholder="e.g. Braids by Friday" {...needField("title")} />
                      </label>
                      <label>
                        Category
                        <select {...needField("category")}>
                          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </label>
                      <label>
                        Budget in naira
                        <input required type="number" inputMode="numeric" min={1} placeholder="7000" {...needField("budget")} />
                      </label>
                      <label>
                        Needed within
                        <select {...needField("hours")}>
                          <option value="6">6 hours</option>
                          <option value="24">24 hours</option>
                          <option value="48">2 days</option>
                          <option value="168">1 week</option>
                        </select>
                      </label>
                      <label>
                        Your name
                        <input required placeholder="e.g. Ada, 200 level" {...needField("buyer")} />
                      </label>
                      <label>
                        WhatsApp number
                        <input required type="tel" placeholder="0803 123 4567" {...needField("whatsapp")} />
                      </label>
                    </div>
                    <p className="hint">Your number stays hidden until a seller taps to chat.</p>
                    <button className="primary" disabled={saving}>{saving ? "Posting..." : "Pin it to the board"}</button>
                  </form>
                )}
                <main className="notes needs">
                  {requests.map((r, i) => {
                    const urgent = new Date(r.deadline).getTime() - Date.now() < 24 * 3600_000;
                    return (
                      <article key={r.id} className="note" data-cat={r.category} style={noteStyle(r.id, i)}>
                        <span className="pin" aria-hidden="true" />
                        <span className="note-top">
                          <span className="tag">{r.category}</span>
                          <span className={urgent ? "stamp urgent" : "stamp"}>{urgent ? "Urgent, " : ""}{timeLeft(r.deadline)}</span>
                        </span>
                        <strong className="note-title">{r.title}</strong>
                        <span className="price">{naira(r.budget)} budget</span>
                        <span className="meta">{r.buyer} · {r.responses} responded</span>
                        {tokens[r.id] && (
                          <div className="note-links">
                            <button className="danger" onClick={async () => {
                              try {
                                await api.removeRequest(r.id, tokens[r.id]);
                                setNotice("Request removed.");
                                await load();
                              } catch {
                                setError("Could not remove that request. Try again in a moment.");
                              }
                            }}>Delete</button>
                          </div>
                        )}
                        <div className="tear">
                          <button className="tab" onClick={() => contactRequest(r)}>I can do it, chat</button>
                        </div>
                      </article>
                    );
                  })}
                  {apiState === "online" && requests.length === 0 && !showRequestForm && (
                    <button className="empty" onClick={() => setShowRequestForm(true)}>
                      <strong>Nothing needed right now</strong>
                      <span>Need braids, a repair, a tutor? Post it and sellers come to you.</span>
                    </button>
                  )}
                </main>
              </>
            )}
          </div>
        </section>
      )}

      {route === "me" && (
        <section className="board">
          <div className="wrap">
            {!user ? (
              <div className="card empty">
                <strong>Seller dashboard</strong>
                <p>Sign in with Google to manage your gigs, badges and reviews.</p>
                <button className="primary" onClick={() => setShowSignInPrompt(true)}>Sign in</button>
              </div>
            ) : (() => {
              const pool = [...featured, ...listings].filter((l, i, a) => a.findIndex((x) => x.id === l.id) === i);
              const mine = pool.filter((l) => myIds.includes(l.id));
              const jobs = mine.reduce((sum, l) => sum + l.completedJobs, 0);
              const asked = mine.reduce((sum, l) => sum + l.interest, 0);
              const allReviews = mine.flatMap((l) => l.reviews.map((r) => ({ ...r, gig: l.title })));
              const rating = allReviews.length
                ? Math.round((allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length) * 10) / 10
                : null;
              return (
                <>
                  <div className="dash-head reveal">
                    {user.picture && <img src={user.picture} alt="" className="dash-avatar" />}
                    <div>
                      <h2>{user.name}</h2>
                      <p>{user.email}</p>
                      <p className="dash-sub">
                        {mine[0]?.department ? `${mine[0].department} · ${mine[0].level} level` : "Seller on HustleBoard"}
                        {mine.some((l) => l.identityVerified) ? " · Identity checked" : ""}
                      </p>
                    </div>
                    <button className="primary dash-post" onClick={openPost}>Post a gig</button><button className="quiet dash-signout" onClick={signOut}>Sign out</button>
                  </div>
                  <div className="my-stats reveal">
                    <div><strong>{mine.length}</strong><span>gigs live</span></div>
                    <div><strong>{jobs}</strong><span>jobs done</span></div>
                    <div><strong>{asked}</strong><span>people asked</span></div>
                    <div><strong>{rating ?? "-"}</strong><span>rating ({allReviews.length})</span></div>
                  </div>
                  {mine.length === 0 ? (
                    <div className="card empty">
                      <strong>No gigs attached yet.</strong>
                      <p>Post a gig while signed in, or open your private edit link once and it attaches automatically.</p>
                      <button className="primary" onClick={openPost}>Post your gig</button>
                    </div>
                  ) : (
                    <main className="notes">
                      {mine.map((l) => (
                        <article key={l.id} className="note dash-note" data-cat={l.category}>
                          <span className="tag">{l.category}</span>
                          <h3>{l.title}</h3>
                          <p className="price">{naira(l.price)}</p>
                          <p className="meta">
                            {l.completedJobs > 0 ? `✓ ${l.completedJobs} done` : "No jobs yet"}
                            {l.interest > 0 ? ` · ${l.interest} asked` : ""}
                            {l.rating !== null ? ` · ★ ${l.rating} (${l.reviewCount})` : ""}
                          </p>
                          <div className="confirm-row">
                            <input inputMode="numeric" maxLength={4} aria-label="Buyer's 4-digit code" placeholder="Buyer code" value={confirmCode} onChange={(e) => setConfirmCode(e.target.value)} />
                            <button className="primary" onClick={() => confirmHandshake(l)}>Confirm job</button>
                          </div>
                          <div className="note-links">
                            <button onClick={() => startEdit(l)}>Edit</button>
                            <button onClick={() => share(l)}>Share</button>
                            <button onClick={() => downloadFlyer(l, `${window.location.origin}${window.location.pathname}`)}>Status flyer</button>
                            <button onClick={() => showGig(l.id)}>View</button>
                            <button className="danger" onClick={() => remove(l)}>Delete</button>
                          </div>
                        </article>
                      ))}
                    </main>
                  )}
                  {allReviews.length > 0 && (
                    <div className="dash-reviews reveal">
                      <h3>Your reviews</h3>
                      <ul className="reviews">
                        {allReviews.slice(0, 10).map((r, n) => (
                          <li key={n}><Stars n={r.rating} /> {r.text} <span className="meta">on {r.gig}</span></li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </section>
      )}

      {showSignInPrompt && !user && (
        <div className="prompt-backdrop" onClick={() => setShowSignInPrompt(false)}>
          <div className="prompt-card" role="dialog" aria-modal="true" aria-label="Sign in to post your gig" onClick={(e) => e.stopPropagation()}>
            <strong>Sign in to post your gig</strong>
            <p>
              Sellers sign in with Google so your gigs, badges and reviews
              stay attached to you. Buyers never need an account.
            </p>
            <div ref={promptBtnRef} className="prompt-google" />
            <button className="quiet" onClick={() => setShowSignInPrompt(false)}>Not now</button>
          </div>
        </div>
      )}

      <footer>
        <div className="wrap footer-grid">
          <div>
            <a className="logo" href="#/" aria-label="HustleBoard, home"><Logo /></a>
            <p className="footer-tag">
              Campus gigs by ACU students, for ACU students. Find who can do
              it, chat on WhatsApp, and agree directly.
            </p>
          </div>
          <nav className="footer-links" aria-label="Footer">
            <a href="#/">Home</a>
            <a href="#/board">The board</a>
            <button className="footer-post" onClick={openPost}>Post your gig</button>
          </nav>
          <div className="footer-safety">
            <strong>Stay safe</strong>
            <p>
              Meet in a public place on campus. Pay after delivery where
              possible. HustleBoard never holds your money, and numbers stay
              hidden until you tap Chat.
            </p>
          </div>
        </div>
        <div className="wrap footer-base">
          <span>© {new Date().getFullYear()} HustleBoard</span>
          <span>Made for Ajayi Crowther University students</span>
        </div>
        {showAdmin && (
          <>
            <input
              className="admin-input"
              type="password"
              aria-label="Admin key"
              placeholder="Admin key"
              value={adminKey}
              onChange={(e) => { setAdminKey(e.target.value); sessionStorage.setItem("hb-admin", e.target.value); }}
            />
            {adminKey && <button className="quiet" onClick={loadReports}>View reports</button>}
            {adminKey && listings.length > 0 && (
              <div className="admin-reports">
                {listings.map((l) => (
                  <article key={l.id}>
                    <strong>{l.title}</strong> by {l.seller}
                    
                    {l.identityVerified ? " · identity checked" : ""}
                    <div>
                      <button className="quiet" onClick={async () => {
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

      {route === "board" && tab === "gigs" && !showForm && !reportingId && (
        <button className="floating-post" onClick={openPost}>Post your gig</button>
      )}

      {/* Feedback lives outside the pages, so it shows wherever the action happened. */}
      {notice && (
        <div className="toast" role="status">
          <span>{notice}</span>
          <button aria-label="Dismiss" onClick={() => setNotice("")}>×</button>
        </div>
      )}
      {error && !offlineBoard && (
        <div className="toast error-toast" role="alert">
          <span>{error}</span>
          {apiState === "offline" && <button onClick={load}>Retry</button>}
          <button aria-label="Dismiss" onClick={() => setError("")}>×</button>
        </div>
      )}

      <dialog
        ref={slipRef}
        className="slip"
        aria-labelledby="slip-title"
        onClose={() => { setSlip(null); setHandshake(null); setSlipNote(""); }}
        onClick={(e) => e.target === e.currentTarget && closeSlip()}
      >
        {slip && (
          <div className="slip-body">
            <div className="slip-head">
              <Mark state={slip.listing && !handshake ? "gripping" : "enter"} size={56} />
              <div>
                <h2 id="slip-title">
                  {handshake?.status === "confirmed"
                    ? `Rate ${slip.who}`
                    : slip.whatsappUrl ? "You've got the slip" : "Job done?"}
                </h2>
                <p>{slip.title}<br />{slip.who}</p>
              </div>
            </div>

            {slip.whatsappUrl && (
              <>
                <p className="slip-safety">Meet in a public place on campus. Pay after delivery where possible.</p>
                <a className="primary cta-link" href={slip.whatsappUrl} target="_blank" rel="noreferrer">Open WhatsApp</a>
              </>
            )}

            {slip.listing && !handshake && <p>Getting your handshake code...</p>}
            {handshake?.status === "pending" && (
              <div className="code-box">
                <p>Your handshake code</p>
                <p className="code" aria-label={handshake.code.split("").join(" ")}>
                  {handshake.code.split("").map((d, i) => <span key={i}>{d}</span>)}
                </p>
                <p>Saved in this browser. Give it to {slip.who} only when the job is done, then you can review.</p>
                {!slip.whatsappUrl && <button className="primary" onClick={checkHandshake}>They entered it, check</button>}
              </div>
            )}
            {handshake?.status === "confirmed" && slip.listing && (
              <div className="code-box">
                <div className="chips">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      className={reviewForm.rating === n ? "chip active" : "chip"}
                      aria-pressed={reviewForm.rating === n}
                      aria-label={`${n} star${n === 1 ? "" : "s"}`}
                      onClick={() => setReviewForm({ ...reviewForm, rating: n })}
                    >
                      {n} ★
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  maxLength={280}
                  aria-label="Your review"
                  placeholder="How was the work?"
                  value={reviewForm.text}
                  onChange={(e) => setReviewForm({ ...reviewForm, text: e.target.value })}
                />
                <button className="primary" onClick={() => submitReview(slip.listing!)}>Post verified review</button>
              </div>
            )}
            {handshake?.status === "reviewed" && <p>You've already reviewed this job. Thanks for keeping the board honest.</p>}
            {handshake?.status === "failed" && (
              <p>Couldn't get your handshake code right now. Tap Job done on the note later to get it.</p>
            )}
            {slipNote && <p className="slip-safety" role="status">{slipNote}</p>}
            <button className="quiet" onClick={closeSlip}>Close</button>
          </div>
        )}
      </dialog>
    </>
  );
}

function Waking() {
  return (
    <div className="waking" role="status">
      <Mark state="gripping" size={96} />
      <strong>Waking the board</strong>
      <p>The server naps when it's quiet, so the first load can take up to a minute.</p>
    </div>
  );
}

function Offline({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="waking" role="alert">
      <Mark state="open" size={96} />
      <strong>Can't reach the board yet</strong>
      <p>The free server sleeps when idle. Give it a few seconds, then try again.</p>
      <button className="sun" onClick={onRetry}>Retry</button>
    </div>
  );
}
