// app/admin/users/page.tsx
//
// WHAT: User Management (/admin/users) — the CENRO staff list.
//
// ADMINISTRATORS ONLY: a CENRO Staff account is sent back to the
//   dashboard. The API checks the role again, so the page is not the only
//   guard.

import { redirect } from "next/navigation";
import { getCurrentStaffSession } from "@/lib/admin-session";
import { listStaffMembers } from "@/lib/staff-reports-api";
import { AdminShell } from "@/components/admin/admin-shell";
import { StaffList } from "@/components/admin/staff-list";
import { LoadProblem } from "@/components/admin/load-problem";

export const metadata = { title: "User Management · CENRO Portal" };

export default async function AdminUsersPage() {
  const session = await getCurrentStaffSession();
  if (!session) redirect("/admin/login");
  if (session.role !== "administrator") redirect("/admin");

  const result = await listStaffMembers(session.accessToken);
  if (!result.ok && result.problem === "refused") redirect("/admin");

  return (
    <AdminShell staff={{ email: session.email, fullName: session.fullName, role: session.role }}>
      {result.ok ? (
        <StaffList staff={result.data} currentUserId={session.userId} />
      ) : (
        <LoadProblem what="the staff list" />
      )}
    </AdminShell>
  );
}
