/**
 * Curseduca API Service
 *
 * Auth: Authorization: Bearer {access_token} + api_key header
 *
 * Prof API (prof.curseduca.pro): Members, Groups, Tags, Reports
 * Clas API (clas.curseduca.pro): Enrollments, Content, Progress
 *
 * Real data structure (verified 2026-04-14):
 *   - 9,510 members
 *   - 37 groups (turmas)
 *   - 61,935 enrollments
 */

const PROF_URL = process.env.CURSEDUCA_PROF_URL || "https://prof.curseduca.pro";
const CLAS_URL = process.env.CURSEDUCA_CLAS_URL || "https://clas.curseduca.pro";
const API_KEY = process.env.CURSEDUCA_API_KEY || "";
const ACCESS_TOKEN = process.env.CURSEDUCA_ACCESS_TOKEN || "";

function getHeaders(): Record<string, string> {
  return {
    "api_key": API_KEY,
    "Authorization": `Bearer ${ACCESS_TOKEN}`,
    "Content-Type": "application/json",
  };
}

async function cursEducaFetch(baseUrl: string, path: string, options?: RequestInit) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...getHeaders(),
      ...options?.headers,
    },
  });

  if (!res.ok) {
    const error = await res.text().catch(() => "Unknown error");
    throw new Error(`Curseduca API error ${res.status}: ${error}`);
  }

  return res.json();
}

// ==================== TYPES ====================

export interface CursEducaMember {
  id: number;
  name: string;
  situation: "ACTIVE" | "INACTIVE";
  email: string;
  image: string | null;
  slug: string;
  document: {
    type: string;
    value: string;
  };
  phone: {
    countryCode: string;
    areaCode: string;
    number: string;
  };
  address: {
    zipcode: string;
    city: string;
    state: string | null;
    country: string;
  };
  lastAccess: string | null;
  createdAt: string;
  updatedAt: string;
  groups: {
    groupId: number;
    name: string;
  }[];
  tags: {
    id: number;
    title: string;
  }[];
}

export interface CursEducaGroup {
  uuid: string;
  id: number;
  name: string;
  createdAt: string;
  externalReference: string | null;
}

export interface CursEducaEnrollment {
  id: number;
  progress: number; // 0-100
  situationId: number; // 1=active, 2=cancelled, etc.
  expiresAt: string | null;
  boughtAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  content: {
    id: number;
    slug: string;
    title: string;
  };
  member: {
    id: number;
    name: string;
    email: string;
    slug: string;
  };
  memberGroup: {
    name: string;
  };
}

export interface PaginatedResponse<T> {
  metadata: {
    totalCount: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
  data: T[];
}

// ==================== MEMBERS (Prof API) ====================

export async function getMembers(params?: {
  limit?: number;
  offset?: number;
  search?: string;
}): Promise<PaginatedResponse<CursEducaMember>> {
  const query = new URLSearchParams();
  query.set("limit", String(params?.limit || 100));
  query.set("offset", String(params?.offset || 0));
  if (params?.search) query.set("search", params.search);

  return cursEducaFetch(PROF_URL, `/members?${query.toString()}`);
}

export async function getMemberByEmail(email: string): Promise<CursEducaMember> {
  return cursEducaFetch(PROF_URL, `/members/email/${encodeURIComponent(email)}`);
}

export async function getMemberById(id: number | string): Promise<CursEducaMember> {
  return cursEducaFetch(PROF_URL, `/members/${id}`);
}

// ==================== GROUPS (Prof API) ====================

export async function getGroups(params?: {
  limit?: number;
  offset?: number;
}): Promise<PaginatedResponse<CursEducaGroup>> {
  const query = new URLSearchParams();
  query.set("limit", String(params?.limit || 50));
  query.set("offset", String(params?.offset || 0));

  return cursEducaFetch(PROF_URL, `/groups?${query.toString()}`);
}

export async function getGroupMembers(groupId: number | string): Promise<PaginatedResponse<CursEducaMember>> {
  return cursEducaFetch(PROF_URL, `/groups/${groupId}/members`);
}

// ==================== ENROLLMENTS (Classroom API) ====================

export async function getEnrollments(params?: {
  limit?: number;
  offset?: number;
}): Promise<PaginatedResponse<CursEducaEnrollment>> {
  const query = new URLSearchParams();
  query.set("limit", String(params?.limit || 100));
  query.set("offset", String(params?.offset || 0));

  return cursEducaFetch(CLAS_URL, `/enrollments?${query.toString()}`);
}

// ==================== REPORTS (Classroom API) ====================

export async function getMemberProgress(memberId: number | string, contentId: number | string) {
  return cursEducaFetch(
    CLAS_URL,
    `/reports/content/${contentId}/members/${memberId}/progress`
  );
}

export async function getMemberLessonActivity(memberId: number | string) {
  return cursEducaFetch(CLAS_URL, `/reports/members/${memberId}/lessons`);
}

// ==================== HELPERS ====================

/**
 * Format phone from Curseduca structure to E.164 string
 */
export function formatPhone(phone: CursEducaMember["phone"] | null | undefined): string | null {
  if (!phone || !phone.number) return null;
  const cc = phone.countryCode || "55";
  const area = phone.areaCode || "";
  return `+${cc}${area}${phone.number}`;
}

/**
 * Iterate all members with pagination
 */
export async function* iterateAllMembers(batchSize = 100) {
  let offset = 0;
  let hasMore = true;

  while (hasMore) {
    const response = await getMembers({ limit: batchSize, offset });
    yield response.data;
    hasMore = response.metadata.hasMore;
    offset += batchSize;
  }
}

/**
 * Iterate all enrollments with pagination
 */
export async function* iterateAllEnrollments(batchSize = 100) {
  let offset = 0;
  let hasMore = true;

  while (hasMore) {
    const response = await getEnrollments({ limit: batchSize, offset });
    yield response.data;
    hasMore = response.metadata.hasMore;
    offset += batchSize;
  }
}
