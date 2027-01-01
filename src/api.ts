export interface Listing {
  id: string;
  title: string;
  category: string;
  price: number;
  description: string;
  seller: string;
  location: string;
  interest: number;
  demo: boolean;
  createdAt: string;
}

export interface NewListing {
  title: string;
  category: string;
  price: number;
  description: string;
  seller: string;
  whatsapp: string;
  location: string;
}

// Set on Vercel to the Render backend URL, e.g. https://hustleboard-api.onrender.com
// Falls back to the local backend during development.
const API_URL = (
  import.meta.env.VITE_API_URL ?? "http://localhost:3000"
).replace(/\/$/, "");

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  health: () => request<{ status: string }>("/api/health"),
  categories: () => request<{ categories: string[] }>("/api/categories"),
  list: (params: { search?: string; category?: string; sort?: string }) => {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v) as [string, string][],
    );
    return request<{ count: number; listings: Listing[] }>(`/api/listings?${query}`);
  },
  create: (input: NewListing) =>
    request<Listing>("/api/listings", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  contact: (id: string) =>
    request<{ demo: boolean; message?: string; whatsappUrl?: string; interest: number }>(
      `/api/listings/${id}/contact`,
    ),
  report: (id: string, reason: string) =>
    request<{ reported: boolean }>(`/api/listings/${id}/report`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  adminReports: (adminKey: string) =>
    request<{
      count: number;
      listings: {
        id: string;
        title: string;
        seller: string;
        reports: number;
        reportDetails: { reason: string; at: string }[];
      }[];
    }>("/api/admin/reports", { headers: { "x-admin-key": adminKey } }),
  remove: (id: string, adminKey: string) =>
    request<void>(`/api/listings/${id}`, {
      method: "DELETE",
      headers: { "x-admin-key": adminKey },
    }),
};
