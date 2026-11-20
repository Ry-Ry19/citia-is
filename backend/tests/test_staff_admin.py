# backend/tests/test_staff_admin.py
#
# WHAT: Tests for the audit log (GET /staff/reviews) and the staff list
#   (GET /staff/members), Stage 16. Both are read only.
#
# NOTHING HERE TOUCHES SUPABASE: the database is a fake in memory.

from datetime import date, datetime, timezone
from uuid import uuid4

import pytest

from database import (
    AuditEntry,
    AuditFilters,
    AuditPage,
    DatabaseUnavailable,
    StaffListEntry,
    StaffMember,
    audit_filter_sql,
)
from tests.test_auth import bearer, make_token
from tests.test_staff_reports import STAFF_ID, FakeDatabase, staff  # noqa: F401  (staff is a fixture)

ADMIN_ID = uuid4()
WHEN = datetime(2026, 11, 16, 14, 53, tzinfo=timezone.utc)


class AdminDatabase(FakeDatabase):
    """MOCK database with an administrator, an audit log and a staff list."""

    def __init__(self, error=None):
        super().__init__()
        self.active[ADMIN_ID] = StaffMember(ADMIN_ID, "Ryan Recososa", "administrator")
        self.list_error = error
        self.audit_filters: list[AuditFilters] = []
        self.staff_requests = 0
        self.audit_page = AuditPage(
            items=[
                AuditEntry("CITS-000020", "rejected", "Test submission made during system testing.", None, WHEN, ADMIN_ID, "Ryan Recososa"),
                AuditEntry("CITS-000019", "verified", None, "Checked on site.", WHEN, STAFF_ID, "Maria Santos"),
            ],
            total=12,
        )
        self.staff = [
            StaffListEntry(ADMIN_ID, "Ryan Recososa", "administrator", "active", WHEN),
            StaffListEntry(STAFF_ID, "Maria Santos", "cenro_staff", "disabled", WHEN),
        ]

    def list_reviews(self, filters):
        if self.list_error:
            raise self.list_error
        self.audit_filters.append(filters)
        return self.audit_page

    def list_staff(self):
        if self.list_error:
            raise self.list_error
        self.staff_requests += 1
        return self.staff


ADMIN = bearer(make_token(sub=ADMIN_ID))
STAFF = bearer(make_token(sub=STAFF_ID))


# ── Audit log ───────────────────────────────────────────────────────────────


def test_audit_log_lists_decisions_with_who_made_them(staff):
    client, database, _ = staff(AdminDatabase())

    response = client.get("/staff/reviews", headers=STAFF)

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 12 and body["limit"] == 50 and body["offset"] == 0
    first = body["items"][0]
    assert first["reference_number"] == "CITS-000020"
    assert first["decision"] == "rejected"
    assert first["reviewer_name"] == "Ryan Recososa"
    assert first["reviewer_id"] == str(ADMIN_ID)
    assert body["items"][1]["staff_notes"] == "Checked on site."
    assert database.audit_filters == [AuditFilters()]


def test_audit_log_passes_filters_through(staff):
    client, database, _ = staff(AdminDatabase())

    response = client.get(
        "/staff/reviews",
        params={"reviewer": str(ADMIN_ID), "decision": "rejected", "from": "2026-11-01", "to": "2026-11-30", "limit": 20, "offset": 40},
        headers=STAFF,
    )

    assert response.status_code == 200
    assert database.audit_filters == [
        AuditFilters(
            reviewer_id=ADMIN_ID,
            decision="rejected",
            date_from=date(2026, 11, 1),
            date_to=date(2026, 11, 30),
            limit=20,
            offset=40,
        )
    ]


@pytest.mark.parametrize(
    "params",
    [
        {"decision": "pending_review"},
        {"reviewer": "not-a-uuid"},
        {"from": "16/11/2026"},
        {"limit": 0},
        {"limit": 201},
        {"offset": -1},
    ],
)
def test_bad_audit_filters_are_refused_before_the_database(staff, params):
    client, database, _ = staff(AdminDatabase())

    response = client.get("/staff/reviews", params=params, headers=STAFF)

    assert response.status_code == 422
    assert database.audit_filters == []


def test_start_date_after_end_date_is_refused(staff):
    client, database, _ = staff(AdminDatabase())

    response = client.get("/staff/reviews", params={"from": "2026-11-30", "to": "2026-11-01"}, headers=STAFF)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_date_range"
    assert database.audit_filters == []


def test_audit_log_never_contains_reporter_details(staff):
    client, _, _ = staff(AdminDatabase())

    text = client.get("/staff/reviews", headers=STAFF).text

    assert "reporter" not in text


def test_the_end_date_includes_that_whole_day():
    where, values = audit_filter_sql(AuditFilters(date_from=date(2026, 11, 16), date_to=date(2026, 11, 16)))

    # From the start of the 16th up to (not including) the start of the 17th.
    assert values == ["2026-11-16", "2026-11-17"]
    assert "Asia/Manila" in where


def test_audit_filter_values_are_parameters_and_never_part_of_the_sql():
    where, values = audit_filter_sql(AuditFilters(reviewer_id=ADMIN_ID, decision="verified"))

    assert str(ADMIN_ID) not in where and "verified" not in where
    assert values == [ADMIN_ID, "verified"]
    assert where.count("%s") == len(values)
    assert audit_filter_sql(AuditFilters()) == ("", [])


# ── Staff list ──────────────────────────────────────────────────────────────


def test_administrator_sees_the_staff_list(staff):
    client, database, _ = staff(AdminDatabase())

    response = client.get("/staff/members", headers=ADMIN)

    assert response.status_code == 200
    assert response.json()["items"] == [
        {"id": str(ADMIN_ID), "full_name": "Ryan Recososa", "role": "administrator", "account_status": "active", "created_at": "2026-11-16T14:53:00Z"},
        {"id": str(STAFF_ID), "full_name": "Maria Santos", "role": "cenro_staff", "account_status": "disabled", "created_at": "2026-11-16T14:53:00Z"},
    ]


def test_cenro_staff_cannot_see_the_staff_list(staff):
    client, database, _ = staff(AdminDatabase())

    response = client.get("/staff/members", headers=STAFF)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "administrators_only"
    assert database.staff_requests == 0


# ── Both ────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("path", ["/staff/reviews", "/staff/members"])
def test_signed_out_and_non_staff_are_refused(staff, path):
    client, database, _ = staff(AdminDatabase())

    assert client.get(path).status_code == 401
    assert client.get(path, headers=bearer(make_token(sub=uuid4()))).status_code == 403
    assert database.audit_filters == [] and database.staff_requests == 0


@pytest.mark.parametrize("path", ["/staff/reviews", "/staff/members"])
@pytest.mark.parametrize("method", ["post", "put", "patch", "delete"])
def test_both_are_read_only(staff, path, method):
    client, _, _ = staff(AdminDatabase())

    assert getattr(client, method)(path, headers=ADMIN).status_code == 405


@pytest.mark.parametrize("path", ["/staff/reviews", "/staff/members"])
def test_database_outage_is_503(staff, path):
    database = AdminDatabase()
    client, _, _ = staff(database)
    database.list_error = DatabaseUnavailable()

    response = client.get(path, headers=ADMIN)

    assert response.status_code == 503
