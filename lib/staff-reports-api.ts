// lib/staff-reports-api.ts
//
// WHAT: The requests the Next.js server makes to the CITIA-IS API for the
//   CENRO admin screens: the dashboard, the reports list, one report, a
//   report's photo, recording a review, and recording a Management
//   Recommendation status.
//
// SERVER ONLY: every function takes the staff member's access token,
//   which exists only on the server (see getCurrentStaffSession). Import
//   this file from server components, server actions and route handlers
//   only — never from a "use client" file.
//
// RESULTS: each function returns { ok: true, data } or { ok: false,
//   problem }, so a page can show a clear message instead of crashing
//   when the API is down.

import {
  toAdminReportDetail,
  toAuditPage,
  toStaffList,
  type AuditPage,
  type StaffMemberRow,
  toDashboardSummary,
  toReportPage,
  type AdminReportDetail,
  type DashboardSummary,
  type RecommendationKey,
  type RecommendationStatus,
  type ReportPage,
  type StatusCode,
  type StudyAreaCode,
} from "@/lib/admin-reports";

const REQUEST_TIMEOUT_MS = 10_000;

export type ApiProblem =
  /** Signed out, or no longer an active staff member. */
  | "refused"
  | "not_found"
  /** The request itself was refused (e.g. a rejection without a reason). */
  | "invalid"
  /** The API, database or storage could not be reached. */
  | "unavailable";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; problem: ApiProblem; message?: string };

function apiBase(): string | null {
  return process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "") || null;
}

function problemFor(status: number): ApiProblem {
  if (status === 401 || status === 403) return "refused";
  if (status === 404) return "not_found";
  // 409: the request is fine but the report is in the wrong state
  // (e.g. a recommendation on a report that is not verified).
  if (status === 400 || status === 409 || status === 422) return "invalid";
  return "unavailable";
}

/** The API's own short message for an error, when it sent one. */
async function apiMessage(response: Response): Promise<string | undefined> {
  return (await apiError(response)).message;
}

/** The API's error code and message (`{ error: { code, message } }`). */
async function apiError(response: Response): Promise<{ code?: string; message?: string }> {
  try {
    const body = (await response.json()) as { error?: { code?: unknown; message?: unknown } };
    return {
      code: typeof body.error?.code === "string" ? body.error.code : undefined,
      message: typeof body.error?.message === "string" ? body.error.message : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * The reply to a write (a review or a recommendation) that failed.
 *
 * SAVED BUT NOT RELOADED: the API answers 503 with a code ending in
 * "_saved_reload_failed" when the record WAS saved but the report could
 * not be read back. That is a success: it is returned as ok with no data,
 * so the action refreshes the page instead of inviting the staff member
 * to save the same record a second time.
 */
async function writeFailure(
  response: Response
): Promise<ApiResult<AdminReportDetail | null>> {
  const { code, message } = await apiError(response);
  if (code?.endsWith("_saved_reload_failed")) return { ok: true, data: null };
  return { ok: false, problem: problemFor(response.status), message };
}

async function request(
  accessToken: string,
  path: string,
  init: RequestInit = {}
): Promise<Response | null> {
  const base = apiBase();
  if (!base) return null;
  try {
    return await fetch(`${base}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return null;
  }
}

async function getJson<T>(
  accessToken: string,
  path: string,
  convert: (raw: unknown) => T
): Promise<ApiResult<T>> {
  const response = await request(accessToken, path);
  if (!response) return { ok: false, problem: "unavailable" };
  if (!response.ok) {
    return { ok: false, problem: problemFor(response.status), message: await apiMessage(response) };
  }
  try {
    return { ok: true, data: convert(await response.json()) };
  } catch {
    return { ok: false, problem: "unavailable" };
  }
}

export interface ReportQuery {
  status?: StatusCode;
  studyArea?: StudyAreaCode;
  search?: string;
  hasLocation?: boolean;
  limit?: number;
  offset?: number;
}

export function getDashboard(accessToken: string): Promise<ApiResult<DashboardSummary>> {
  return getJson(accessToken, "/staff/dashboard", toDashboardSummary);
}

export function listReports(
  accessToken: string,
  query: ReportQuery = {}
): Promise<ApiResult<ReportPage>> {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.studyArea) params.set("study_area", query.studyArea);
  if (query.search?.trim()) params.set("q", query.search.trim().slice(0, 100));
  if (query.hasLocation) params.set("has_location", "true");
  params.set("limit", String(query.limit ?? 25));
  params.set("offset", String(query.offset ?? 0));
  return getJson(accessToken, `/staff/reports?${params}`, toReportPage);
}

/** A reference number as the database writes it, e.g. CITS-000021. */
export const REFERENCE_PATTERN = /^CITS-\d{6,12}$/;

export function getReport(
  accessToken: string,
  reference: string
): Promise<ApiResult<AdminReportDetail>> {
  if (!REFERENCE_PATTERN.test(reference)) {
    return Promise.resolve({ ok: false, problem: "not_found" });
  }
  return getJson(accessToken, `/staff/reports/${reference}`, toAdminReportDetail);
}

export interface ReviewInput {
  decision: "verified" | "rejected";
  rejectionReason: string | null;
  staffNotes: string | null;
}

export async function addReview(
  accessToken: string,
  reference: string,
  review: ReviewInput
): Promise<ApiResult<AdminReportDetail | null>> {
  if (!REFERENCE_PATTERN.test(reference)) return { ok: false, problem: "not_found" };
  const response = await request(accessToken, `/staff/reports/${reference}/reviews`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      decision: review.decision,
      rejection_reason: review.rejectionReason,
      staff_notes: review.staffNotes,
    }),
  });
  if (!response) return { ok: false, problem: "unavailable" };
  if (!response.ok) return writeFailure(response);
  try {
    return { ok: true, data: toAdminReportDetail(await response.json()) };
  } catch {
    // The decision was saved; only the reply could not be read.
    return { ok: true, data: null };
  }
}

export interface RecommendationInput {
  key: RecommendationKey;
  status: RecommendationStatus;
  notes: string | null;
}

/** Records one Management Recommendation status on a verified report. */
export async function addRecommendation(
  accessToken: string,
  reference: string,
  record: RecommendationInput
): Promise<ApiResult<AdminReportDetail | null>> {
  if (!REFERENCE_PATTERN.test(reference)) return { ok: false, problem: "not_found" };
  const response = await request(accessToken, `/staff/reports/${reference}/recommendations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recommendation_key: record.key,
      status: record.status,
      notes: record.notes,
    }),
  });
  if (!response) return { ok: false, problem: "unavailable" };
  if (!response.ok) return writeFailure(response);
  try {
    return { ok: true, data: toAdminReportDetail(await response.json()) };
  } catch {
    // The record was saved; only the reply could not be read.
    return { ok: true, data: null };
  }
}

/** The raw photo reply, passed straight through to the browser. */
export async function getReportPhoto(
  accessToken: string,
  reference: string
): Promise<Response | null> {
  if (!REFERENCE_PATTERN.test(reference)) return null;
  return request(accessToken, `/staff/reports/${reference}/photo`);
}

export interface AuditQuery {
  reviewerId?: string;
  decision?: "verified" | "rejected";
  /** YYYY-MM-DD, whole days in Philippine time. */
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export function getAuditLog(
  accessToken: string,
  query: AuditQuery = {}
): Promise<ApiResult<AuditPage>> {
  const params = new URLSearchParams();
  if (query.reviewerId) params.set("reviewer", query.reviewerId);
  if (query.decision) params.set("decision", query.decision);
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  params.set("limit", String(query.limit ?? 50));
  params.set("offset", String(query.offset ?? 0));
  return getJson(accessToken, `/staff/reviews?${params}`, toAuditPage);
}

/** Administrators only; anyone else gets problem "refused". */
export function listStaffMembers(accessToken: string): Promise<ApiResult<StaffMemberRow[]>> {
  return getJson(accessToken, "/staff/members", toStaffList);
}
