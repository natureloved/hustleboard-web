export interface Review { rating: number; text: string; at: string; }

export interface Listing {
  id: string; title: string; category: string; price: number;
  description: string; seller: string; location: string;
  department: string; level: string;
  matricOnFile: boolean; identityVerified: boolean;
  interest: number; completedJobs: number; reviews: Review[];
  reviewCount: number; rating: number | null; createdAt: string;
  manageToken?: string;
}

export interface NewListing {
  title: string; category: string; price: number; description: string;
  seller: string; whatsapp: string; location: string;
  department: string; level: string; matric: string;
}

export interface GigRequest {
  id: string; title: string; category: string; budget: number;
  buyer: string; deadline: string; responses: number;
  createdAt: string; manageToken?: string;
}

const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Stable anonymous visitor id so interest counts once per person. */
export function visitorId(): string {
  let id = localStorage.getItem("hb-visitor");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("hb-visitor", id); }
  return id;
}

export interface SellerUser { email: string; name: string; picture: string; }
export const sessionToken = () => localStorage.getItem("hb-session") ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = sessionToken();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "x-visitor-id": visitorId(),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  googleSignIn: (credential: string) =>
    request<{ token: string; user: SellerUser }>("/api/auth/google", {
      method: "POST", body: JSON.stringify({ credential }),
    }),
  me: () => request<{ user: SellerUser; myListings: string[] }>("/api/auth/me"),
  claim: (id: string, token: string) =>
    request<Listing>(`/api/listings/${id}/claim`, {
      method: "POST", headers: { "x-manage-token": token },
    }),
  health: () => request<{ status: string }>("/api/health"),
  categories: () => request<{ categories: string[] }>("/api/categories"),
  list: (params: { search?: string; category?: string; sort?: string; maxPrice?: string }) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
    return request<{ count: number; listings: Listing[] }>(`/api/listings?${query}`);
  },
  create: (input: NewListing) =>
    request<Listing>("/api/listings", { method: "POST", body: JSON.stringify(input) }),
  update: (id: string, token: string, input: Partial<NewListing>) =>
    request<Listing>(`/api/listings/${id}`, {
      method: "PATCH", headers: { "x-manage-token": token }, body: JSON.stringify(input),
    }),
  contact: (id: string) =>
    request<{ whatsappUrl: string; interest: number }>(`/api/listings/${id}/contact`),
  handshake: (id: string) =>
    request<{ code: string; status: string }>(`/api/listings/${id}/handshake`, { method: "POST" }),
  handshakeStatus: (code: string) =>
    request<{ status: string; listingId: string }>(`/api/handshake/${code}`),
  confirmHandshake: (id: string, code: string, token: string) =>
    request<{ confirmed: boolean; completedJobs: number }>(`/api/listings/${id}/handshake/confirm`, {
      method: "POST", headers: { "x-manage-token": token }, body: JSON.stringify({ code }),
    }),
  review: (id: string, code: string, rating: number, text: string) =>
    request<Listing>(`/api/listings/${id}/reviews`, {
      method: "POST", body: JSON.stringify({ code, rating, text }),
    }),
  report: (id: string, reason: string) =>
    request<{ reported: boolean }>(`/api/listings/${id}/report`, {
      method: "POST", body: JSON.stringify({ reason }),
    }),
  adminVerify: (id: string, adminKey: string, verified: boolean) =>
    request<Listing>(`/api/admin/listings/${id}/verify`, {
      method: "POST",
      headers: { "x-admin-key": adminKey },
      body: JSON.stringify({ verified }),
    }),
  adminReports: (adminKey: string) =>
    request<{ count: number; listings: { id: string; title: string; seller: string; reports: number; reportDetails: { reason: string; at: string }[] }[] }>(
      "/api/admin/reports", { headers: { "x-admin-key": adminKey } }),
  remove: (id: string, token: string, isAdmin = false) =>
    request<void>(`/api/listings/${id}`, {
      method: "DELETE",
      headers: isAdmin ? { "x-admin-key": token } : { "x-manage-token": token },
    }),
  requests: () => request<{ count: number; requests: GigRequest[] }>("/api/requests"),
  createRequest: (input: { title: string; category: string; budget: number; buyer: string; whatsapp: string; hours: number }) =>
    request<GigRequest>("/api/requests", { method: "POST", body: JSON.stringify(input) }),
  requestContact: (id: string) =>
    request<{ whatsappUrl: string; responses: number }>(`/api/requests/${id}/contact`),
  removeRequest: (id: string, token: string) =>
    request<void>(`/api/requests/${id}`, { method: "DELETE", headers: { "x-manage-token": token } }),
};
