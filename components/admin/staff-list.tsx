// components/admin/staff-list.tsx
//
// WHAT: User Management (/admin/users) — the list of CENRO staff accounts
//   that can sign in to the portal. Administrators only.
//
// READ ONLY ON PURPOSE: adding a person or disabling an account means
//   changing Supabase Auth and the staff_profiles table. The CITIA-IS
//   API's database account is not allowed to do that, by design, so it is
//   done in the Supabase Dashboard. The steps are shown on the page.

import { StaffAvatar } from "@/components/admin/staff-avatar";
import { ROLE_LABEL, type StaffMemberRow } from "@/lib/admin-reports";
import { cn } from "@/lib/utils";

export function StaffList({
  staff,
  currentUserId,
}: {
  staff: StaffMemberRow[];
  currentUserId: string;
}) {
  const active = staff.filter((member) => member.active).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="section-title text-foreground">User Management</h1>
        <p className="mt-2 max-w-[44rem] text-base leading-relaxed text-muted-foreground">
          The CENRO staff accounts that can sign in to this portal.{" "}
          <strong className="font-semibold text-foreground">{active}</strong> active of{" "}
          {staff.length}.
        </p>
      </div>

      <section
        aria-label="Staff accounts"
        className="overflow-hidden rounded-lg border border-border bg-card"
      >
        {staff.length === 0 ? (
          <p className="px-6 py-14 text-center text-sm text-muted-foreground">
            No staff accounts were found.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {staff.map((member) => (
              <li
                key={member.id}
                className={cn(
                  "flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4",
                  !member.active && "opacity-70"
                )}
              >
                <StaffAvatar
                  staff={{ fullName: member.fullName, role: member.role, email: "" }}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-base font-semibold text-foreground">
                    {member.fullName}
                    {member.id === currentUserId && (
                      <span className="ml-2 text-sm font-normal text-muted-foreground">(you)</span>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {ROLE_LABEL[member.role]} · added {member.addedOn}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 text-sm font-medium text-foreground">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-2 w-2 rounded-full",
                      member.active ? "bg-success" : "bg-muted-foreground"
                    )}
                  />
                  {member.active ? "Active" : "Disabled"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section
        aria-labelledby="manage-heading"
        className="max-w-[48rem] rounded-lg border border-border bg-card p-5"
      >
        <h2 id="manage-heading" className="text-lg font-semibold text-foreground">
          Adding or disabling a staff account
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          These changes are made in the Supabase Dashboard, so that the public part of
          CITIA-IS can never create or change staff accounts.
        </p>
        <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-foreground">
          <li>
            <strong className="font-semibold">Add:</strong> in Authentication → Users, choose
            Add user → Create new user, enter the email and a strong password, and tick
            Auto Confirm User. Then create their staff profile in the SQL Editor, with the
            statement in <code className="rounded bg-muted px-1">docs/ADMIN_AUTH_SETUP.md</code>{" "}
            (step 3).
          </li>
          <li>
            <strong className="font-semibold">Disable:</strong> set the person&apos;s{" "}
            <code className="rounded bg-muted px-1">account_status</code> to{" "}
            <code className="rounded bg-muted px-1">disabled</code>. They lose access on their
            next page load. Accounts are disabled rather than deleted, because their review
            decisions stay in the record.
          </li>
        </ol>
      </section>
    </div>
  );
}
