// components/admin/report-recommendations.tsx
//
// WHAT: The Management Recommendations section of a report's review page.
//   For a VERIFIED Mahogany sighting, CENRO staff record the status of
//   each recommendation: Proposed, In progress, Completed or Withdrawn.
//
// HOW IT KEEPS THE RECORD: a new status is ADDED; earlier ones are kept
//   and shown under "Earlier records". The newest record for a
//   recommendation is its current status. Who recorded it comes from the
//   signed-in staff member's token (recordRecommendation), never from this
//   form.
//
// NOT VERIFIED: the forms are hidden and a note explains why. Any records
//   made while the report was verified are still shown.
//
// PROVISIONAL: the list and the statuses are the thesis team's draft,
//   pending confirmation by CENRO Iligan City. The page says so.

"use client";

import { useActionState } from "react";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/common/status-badge";
import { recordRecommendation, type RecommendationState } from "@/app/admin/actions";
import {
  RECOMMENDATION_STATUSES,
  RECOMMENDATION_STATUS_LABEL,
  recommendationStatusVariant,
  type RecommendationEntry,
  type RecommendationStatus,
  type RecordedRecommendationStatus,
} from "@/lib/admin-reports";
import { SPECIES_CATALOG, type ManagementRecommendationItem } from "@/lib/species-data";

const MAHOGANY_RECOMMENDATIONS: ManagementRecommendationItem[] =
  SPECIES_CATALOG.find((species) => species.id === "sp-mahogany")?.managementRecommendations ?? [];

/**
 * The status offered first in the form: the usual next step. After a final
 * status (Completed, Withdrawn) or one this website does not know, there is
 * no usual next step, so nothing is pre-selected and staff must choose;
 * this stops a click on "Record status" from silently repeating the
 * current status.
 */
function nextStatus(current: RecordedRecommendationStatus | null): RecommendationStatus | "" {
  if (current === null) return "proposed";
  if (current === "proposed") return "in_progress";
  if (current === "in_progress") return "completed";
  return "";
}

/**
 * The title as it was SAVED with the record (title_snapshot), shown only
 * when it differs from today's title, so the record stays truthful if the
 * wording of a recommendation is changed later.
 */
function SavedTitle({ entry, item }: { entry: RecommendationEntry; item: ManagementRecommendationItem }) {
  if (!entry.title || entry.title === item.title) return null;
  return <span className="text-muted-foreground"> · recorded as &ldquo;{entry.title}&rdquo;</span>;
}

export function ReportRecommendations({
  reference,
  verified,
  history,
}: {
  reference: string;
  verified: boolean;
  /** Newest first, every key mixed together. */
  history: RecommendationEntry[];
}) {
  const hasHistory = history.length > 0;

  return (
    <section
      aria-labelledby="recommendations-heading"
      className="rounded-lg border border-border bg-card p-5"
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h2 id="recommendations-heading" className="text-lg font-semibold text-foreground">
          Management Recommendations
        </h2>
        <p className="text-sm text-muted-foreground">Draft list, pending CENRO confirmation</p>
      </div>
      <p className="mt-1 max-w-[48rem] text-sm leading-relaxed text-muted-foreground">
        {verified
          ? "Record what CENRO is doing about this tree. Each change is added to the record; earlier entries are kept."
          : "Recommendations can be recorded once the report is verified."}
      </p>

      {(verified || hasHistory) && (
        <ul className="mt-5 grid gap-4 xl:grid-cols-2">
          {MAHOGANY_RECOMMENDATIONS.map((item) => {
            const records = history.filter((entry) => entry.key === item.id);
            if (!verified && records.length === 0) return null;
            return (
              <RecommendationCard
                key={item.id}
                reference={reference}
                item={item}
                records={records}
                editable={verified}
              />
            );
          })}
        </ul>
      )}
    </section>
  );
}

function RecommendationCard({
  reference,
  item,
  records,
  editable,
}: {
  reference: string;
  item: ManagementRecommendationItem;
  records: RecommendationEntry[];
  editable: boolean;
}) {
  const [state, formAction, pending] = useActionState<RecommendationState, FormData>(
    recordRecommendation,
    {}
  );
  const [current, ...earlier] = records;
  const headingId = `${item.id}-heading`;

  return (
    <li
      aria-labelledby={headingId}
      className="flex flex-col rounded-lg border border-border bg-background p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 id={headingId} className="text-base font-semibold text-foreground">
          {item.title}
        </h3>
        {current ? (
          <StatusBadge
            label={RECOMMENDATION_STATUS_LABEL[current.status]}
            variant={recommendationStatusVariant(current.status)}
          />
        ) : (
          <span className="text-sm text-muted-foreground">Not recorded</span>
        )}
      </div>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.purpose}</p>

      {current && (
        <div className="mt-3 border-l-2 border-border pl-3 text-sm">
          <p className="text-muted-foreground">
            {current.recorderName} · {current.recordedAt}
            <SavedTitle entry={current} item={item} />
          </p>
          {current.notes && <p className="mt-0.5 text-foreground">{current.notes}</p>}
        </div>
      )}

      {earlier.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="focus-ring w-fit cursor-pointer rounded-sm text-muted-foreground hover:text-foreground">
            Earlier records ({earlier.length})
          </summary>
          <ol className="mt-2 space-y-2 border-l-2 border-border pl-3">
            {earlier.map((entry, index) => (
              <li key={`${entry.recordedAt}-${index}`}>
                <p className="text-foreground">
                  <span className="font-semibold">{RECOMMENDATION_STATUS_LABEL[entry.status]}</span>{" "}
                  <span className="text-muted-foreground">
                    · {entry.recorderName} · {entry.recordedAt}
                  </span>
                  <SavedTitle entry={entry} item={item} />
                </p>
                {entry.notes && <p className="text-muted-foreground">{entry.notes}</p>}
              </li>
            ))}
          </ol>
        </details>
      )}

      {editable && (
        // Keyed on the newest record, so the form starts fresh (with the
        // next suggested status) after each save.
        <form
          key={current ? `${current.recordedAt}-${records.length}` : "new"}
          action={formAction}
          className="mt-auto space-y-3 pt-4"
        >
          <input type="hidden" name="reference" value={reference} />
          <input type="hidden" name="key" value={item.id} />
          <input type="hidden" name="currentStatus" value={current?.status ?? ""} />
          <div className="grid gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <label className="block space-y-1.5 text-sm font-semibold text-foreground">
              Status
              <select
                name="status"
                required
                defaultValue={nextStatus(current?.status ?? null)}
                className="focus-ring block h-10 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground"
              >
                <option value="" disabled>
                  Choose a status
                </option>
                {RECOMMENDATION_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {RECOMMENDATION_STATUS_LABEL[status]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5 text-sm font-semibold text-foreground">
              Notes{" "}
              <span className="font-normal text-muted-foreground">(needed when withdrawing)</span>
              <Textarea
                name="notes"
                maxLength={2000}
                rows={2}
                placeholder="What was done, or why."
                className="min-h-10 text-sm font-normal"
              />
            </label>
          </div>

          {state.error && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {state.error}
            </p>
          )}
          {state.saved && !pending && (
            <p role="status" className="flex items-center gap-2 text-sm text-foreground">
              <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
              Recorded as {RECOMMENDATION_STATUS_LABEL[state.saved].toLowerCase()}.
            </p>
          )}

          <Button
            type="submit"
            variant="outline"
            disabled={pending}
            className="h-10 px-4 text-sm font-semibold"
          >
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            {pending ? "Saving…" : "Record status"}
          </Button>
        </form>
      )}
    </li>
  );
}
