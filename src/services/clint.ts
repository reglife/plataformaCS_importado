const API_URL = process.env.CLINT_API_URL || "https://api.clint.digital";
const API_TOKEN = process.env.CLINT_API_TOKEN || "";

async function clintFetch(path: string, options?: RequestInit) {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "api-token": API_TOKEN,
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!res.ok) {
    const error = await res.text().catch(() => "Unknown error");
    throw new Error(`Clint API error ${res.status}: ${error}`);
  }

  return res.json();
}

// ==================== CONTACTS ====================

export async function getContacts(params?: {
  limit?: number;
  offset?: number;
  name?: string;
  email?: string;
  phone?: string;
  tag_names?: string[];
}) {
  const query = new URLSearchParams();
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));
  if (params?.name) query.set("name", params.name);
  if (params?.email) query.set("email", params.email);
  if (params?.phone) query.set("phone", params.phone);
  if (params?.tag_names) {
    params.tag_names.forEach((t) => query.append("tag_names[]", t));
  }

  return clintFetch(`/v1/contacts?${query.toString()}`);
}

export async function getContact(id: string) {
  return clintFetch(`/v1/contacts/${id}`);
}

export async function createContact(data: {
  name: string;
  email?: string;
  ddi?: string;
  phone?: string;
  origin_id?: string;
  tag_ids?: string[];
  fields?: Record<string, unknown>;
}) {
  return clintFetch("/v1/contacts", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateContact(id: string, data: Record<string, unknown>) {
  return clintFetch(`/v1/contacts/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function addTagsToContact(contactId: string, tagIds: string[]) {
  return clintFetch(`/v1/contacts/${contactId}/tags`, {
    method: "POST",
    body: JSON.stringify({ tag_ids: tagIds }),
  });
}

// ==================== DEALS ====================

export async function getDeals(params?: {
  limit?: number;
  offset?: number;
  status?: "OPEN" | "WON" | "LOST";
  contact_id?: string;
  user_id?: string;
  stage_id?: string;
}) {
  const query = new URLSearchParams();
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));
  if (params?.status) query.set("status", params.status);
  if (params?.contact_id) query.set("contact_id", params.contact_id);
  if (params?.user_id) query.set("user_id", params.user_id);
  if (params?.stage_id) query.set("stage_id", params.stage_id);

  return clintFetch(`/v1/deals?${query.toString()}`);
}

export async function getDeal(id: string) {
  return clintFetch(`/v1/deals/${id}`);
}

export async function createDeal(data: {
  contact_id: string;
  origin_id?: string;
  stage_id?: string;
  fields?: Record<string, unknown>;
}) {
  return clintFetch("/v1/deals", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

// ==================== TAGS ====================

export async function getTags(params?: { limit?: number; offset?: number }) {
  const query = new URLSearchParams();
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.offset) query.set("offset", String(params.offset));

  return clintFetch(`/v1/tags?${query.toString()}`);
}

// ==================== USERS ====================

export async function getUsers() {
  return clintFetch("/v1/users");
}
