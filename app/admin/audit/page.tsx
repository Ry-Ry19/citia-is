// app/admin/audit/page.tsx
//
// WHAT: The Audit Log (/admin/audit): every review decision across all
//   reports.
//
// AUTH AND DATA: a server component. It checks the staff session, reads
//   the filters from the address, and asks the CITIA-IS API for that page
//   of decisions with the staff member's access token. Administrators also
//   get the staff list, to filter by who made a decision.

import { redirect } from "next/navigation";
import { getCurrentStaffSession } from "@/lib/admin-session";
import { getAuditLog, listStaffMembers } from "@/lib/staff-reports-api";
import { AdminShell } from "@/components/admin/admin-shell";
import { AuditLog, type AuditFilters } from "@/components/admin/audit-log";
import { LoadProblem } from "@/components/admin/load-problem";

export const metadata = { title: "Audit Log · CENRO Portal" };

const PAGE_SIZE = 50;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f-]{36}$/i;

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getCurrentStaffSession();
  if (!session) redirect("/admin/login");

  const raw = await searchParams;
  const decision = one(raw.decision);
  const reviewer = one(raw.reviewer);
  // Unknown values in the address are ignored rather than sent on.
  const filters: AuditFilters = {
    decision: decision === "verified" || decision === "rejected" ? decision : null,
    reviewer: ID.test(reviewer) ? reviewer : null,
    from: DAY.test(one(raw.from)) ? one(raw.from) : "",
    to: DAY.test(one(raw.to)) ? one(raw.to) : "",
    page: Math.max(1, Math.min(10_000, Number.parseInt(one(raw.page), 10) || 1)),
  };
  if (filters.from && filters.to && filters.from > filters.to) {
    [filters.from, filters.to] = [filters.to, filters.from];
  }

  const [result, staffList] = await Promise.all([
    getAuditLog(session.accessToken, {
      decision: filters.decision ?? undefined,
      reviewerId: filters.reviewer ?? undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      limit: PAGE_SIZE,
      offset: (filters.page - 1) * PAGE_SIZE,
    }),
    session.role === "administrator" ? listStaffMembers(session.accessToken) : null,
  ]);
  if (!result.ok && result.problem === "refused") redirect("/admin/login?notice=expired");

  return (
    <AdminShell staff={{ email: session.email, fullName: session.fullName, role: session.role }}>
      {result.ok ? (
        <AuditLog
          page={result.data}
          filters={filters}
          reviewers={staffList?.ok ? staffList.data : null}
        />
      ) : (
        <LoadProblem what="the audit log" />
      )}
    </AdminShell>
  );
}
