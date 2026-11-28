// components/admin/audit-log.tsx
//
// WHAT: The Audit Log (/admin/audit): every review decision across all
//   reports, newest first, with who made it and why.
//
// It is a record, not a workspace: nothing here can be changed. Decisions
// are only ever added (on a report's review page); the database keeps
// every one.
//
// FILTERS live in the page address (?decision=…&reviewer=…&from=…&to=…&page=…)
// like the Reports Queue, so the server asks the API for exactly that page
// and a filtered view can be bookmarked.

"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/common/status-badge";
import { statusVariant, type AuditPage, type StaffMemberRow } from "@/lib/admin-reports";
import { cn } from "@/lib/utils";

export interface AuditFilters {
  decision: "verified" | "rejected" | null;
  reviewer: string | null;
  from: string;
  to: string;
  page: number;
}

const fieldClass =
  "focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground";

export function AuditLog({
  page,
  filters,
  reviewers,
}: {
  page: AuditPage;
  filters: AuditFilters;
  /** Null when the staff list is not available to this account. */
  reviewers: StaffMemberRow[] | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [from, setFrom] = useState(filters.from);
  const [to, setTo] = useState(filters.to);

  function go(changes: Partial<AuditFilters>) {
    const next = { ...filters, page: 1, ...changes };
    const params = new URLSearchParams();
    if (next.decision) params.set("decision", next.decision);
    if (next.reviewer) params.set("reviewer", next.reviewer);
    if (next.from) params.set("from", next.from);
    if (next.to) params.set("to", next.to);
    if (next.page > 1) params.set("page", String(next.page));
    const query = params.toString();
    startTransition(() => router.push(query ? `${pathname}?${query}` : pathname));
  }

  function applyDates(event: FormEvent) {
    event.preventDefault();
    go({ from, to });
  }

  const isFiltered = Boolean(filters.decision || filters.reviewer || filters.from || filters.to);
  const first = page.total === 0 ? 0 : page.offset + 1;
  const last = page.offset + page.items.length;
  const pages = Math.max(1, Math.ceil(page.total / page.limit));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title text-foreground">Audit Log</h1>
        <p className="mt-2 max-w-[44rem] text-base leading-relaxed text-muted-foreground">
          Every review decision recorded by CENRO staff, newest first. Decisions are
          only ever added, so this is the full record.
        </p>
      </div>

      {/* ── Filters ───────────────────────────────────────────── */}
      <div className="flex flex-col gap-3 border-y border-border py-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
            Decision
            <select
              value={filters.decision ?? ""}
              onChange={(event) =>
                go({ decision: (event.target.value || null) as AuditFilters["decision"] })
              }
              className={fieldClass}
            >
              <option value="">All decisions</option>
              <option value="verified">Verified</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>

          {reviewers && (
            <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
              Staff member
              <select
                value={filters.reviewer ?? ""}
                onChange={(event) => go({ reviewer: event.target.value || null })}
                className={fieldClass}
              >
                <option value="">Everyone</option>
                {reviewers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.fullName}
                  </option>
                ))}
              </select>
            </label>
          )}

          <form onSubmit={applyDates} className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
              From
              <input
                type="date"
                value={from}
                max={to || undefined}
                onChange={(event) => setFrom(event.target.value)}
                className={fieldClass}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
              To
              <input
                type="date"
                value={to}
                min={from || undefined}
                onChange={(event) => setTo(event.target.value)}
                className={fieldClass}
              />
            </label>
            <Button type="submit" variant="outline" className="h-10 px-4 text-sm">
              Apply dates
            </Button>
          </form>

          {isFiltered && (
            <Button
              variant="ghost"
              onClick={() => {
                setFrom("");
                setTo("");
                go({ decision: null, reviewer: null, from: "", to: "" });
              }}
              className="h-10 px-3 text-sm text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* ── The record ────────────────────────────────────────── */}
      <section
        aria-label="Review decisions"
        aria-busy={isPending}
        className={cn(
          "overflow-hidden rounded-lg border border-border bg-card transition-opacity",
          isPending && "opacity-60"
        )}
      >
        {page.items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-base font-semibold text-foreground">
              {isFiltered ? "No decisions match these filters" : "No decisions recorded yet"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {isFiltered
                ? "Try other filters, or reset them."
                : "Decisions made on a report's review page appear here."}
            </p>
          </div>
        ) : (
          <ol className="divide-y divide-border">
            {page.items.map((entry, index) => (
              <li
                key={`${entry.referenceNumber}-${entry.reviewedAt}-${index}`}
                className="grid gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[11rem_minmax(0,1fr)_auto]"
              >
                <div className="text-sm">
                  <p className="font-semibold text-foreground">{entry.reviewedAt}</p>
                  <p className="text-muted-foreground">{entry.reviewerName}</p>
                </div>

                <div className="min-w-0 text-sm">
                  <p className="text-foreground">
                    <Link
                      href={`/admin/reports/${entry.referenceNumber}`}
                      className="focus-ring rounded-sm font-semibold tabular-nums hover:underline"
                    >
                      {entry.referenceNumber}
                    </Link>{" "}
                    marked {entry.decision.toLowerCase()}
                  </p>
                  {entry.rejectionReason && (
                    <p className="mt-1 text-foreground">
                      <span className="font-semibold">Reason:</span> {entry.rejectionReason}
                    </p>
                  )}
                  {entry.staffNotes && (
                    <p className="mt-1 text-muted-foreground">
                      <span className="font-semibold text-foreground">Notes:</span>{" "}
                      {entry.staffNotes}
                    </p>
                  )}
                </div>

                <div className="md:text-right">
                  <StatusBadge label={entry.decision} variant={statusVariant(entry.decision)} />
                </div>
              </li>
            ))}
          </ol>
        )}

        <div className="flex flex-col gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span aria-live="polite" className="flex items-center gap-2">
            {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Showing {first}–{last} of {page.total}{" "}
            {page.total === 1 ? "decision" : "decisions"}
          </span>
          {pages > 1 && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                disabled={filters.page <= 1 || isPending}
                onClick={() => go({ page: filters.page - 1 })}
                className="h-9 px-3 text-sm"
              >
                Previous
              </Button>
              <span>
                Page {filters.page} of {pages}
              </span>
              <Button
                variant="outline"
                disabled={filters.page >= pages || isPending}
                onClick={() => go({ page: filters.page + 1 })}
                className="h-9 px-3 text-sm"
              >
                Next
              </Button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
