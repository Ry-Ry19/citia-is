# backend/tests/test_staff_recommendations.py
#
# WHAT: Tests for recording Management Recommendations on a verified
#   report: POST /staff/reports/{reference}/recommendations.
#
# Uses the fakes from test_staff_reports.py; no real database is touched.

import pytest

from database import (
    DatabaseUnavailable,
    RecommendationEntry,
    RecommendationNotSaved,
)
from recommendations import RECOMMENDATIONS
from tests.test_staff_reports import (
    SIGNED_IN,
    STAFF_ID,
    WHEN,
    FakeDatabase,
    detail,
    staff,  # noqa: F401  (pytest fixture)
)

PATH = "/staff/reports/CITS-000021/recommendations"


class RecommendingDatabase(FakeDatabase):
    """MOCK: remembers recommendation records like the real table does."""

    def __init__(self, status="verified", error=None, refuse=False):
        super().__init__()
        self.details["CITS-000021"] = detail(review_status=status)
        self.records = []
        self.record_error = error
        self.refuse = refuse

    def add_recommendation(self, record):
        if self.record_error:
            raise self.record_error
        if self.refuse:
            raise RecommendationNotSaved
        current = self.details.get(record.reference_number)
        if current is None:
            return "report_not_found"
        if current.review_status != "verified":
            return "report_not_verified"
        self.records.append(record)
        self.details[record.reference_number] = detail(
            review_status="verified",
            recommendations=[
                RecommendationEntry(
                    record.recommendation_key, record.title, record.status, record.notes, WHEN, "Maria Santos"
                ),
                *current.recommendations,
            ],
        )
        return "saved"


def test_staff_can_record_a_recommendation_and_get_the_report_back(staff):
    client, database, _ = staff(RecommendingDatabase())

    response = client.post(
        PATH,
        json={"recommendation_key": "rec-mah-01", "status": "in_progress", "notes": "  Site visit set.  "},
        headers=SIGNED_IN,
    )

    assert response.status_code == 201
    [entry] = response.json()["recommendations"]
    assert entry["recommendation_key"] == "rec-mah-01"
    assert entry["status"] == "in_progress"
    assert entry["title"] == RECOMMENDATIONS["rec-mah-01"]
    [saved] = database.records
    assert saved.notes == "Site visit set."
    assert saved.recorded_by == STAFF_ID


def test_a_later_status_is_added_on_top_of_the_earlier_one(staff):
    client, _, _ = staff(RecommendingDatabase())

    client.post(PATH, json={"recommendation_key": "rec-mah-02", "status": "proposed"}, headers=SIGNED_IN)
    response = client.post(
        PATH, json={"recommendation_key": "rec-mah-02", "status": "completed"}, headers=SIGNED_IN
    )

    statuses = [entry["status"] for entry in response.json()["recommendations"]]
    assert statuses == ["completed", "proposed"]


def test_the_title_always_comes_from_the_api_list(staff):
    client, database, _ = staff(RecommendingDatabase())

    response = client.post(
        PATH,
        json={"recommendation_key": "rec-mah-03", "status": "proposed", "title": "Made up"},
        headers=SIGNED_IN,
    )

    # An extra field is refused outright, so a title can never be sent.
    assert response.status_code == 422
    assert database.records == []


@pytest.mark.parametrize(
    "body",
    [
        {"recommendation_key": "rec-mol-01", "status": "proposed"},  # not a Mahogany key
        {"recommendation_key": "rec-mah-99", "status": "proposed"},
        {"recommendation_key": "rec-mah-01", "status": "done"},
        {"recommendation_key": "rec-mah-01"},
        {"recommendation_key": "rec-mah-01", "status": "withdrawn"},  # no reason
        {"recommendation_key": "rec-mah-01", "status": "withdrawn", "notes": "   "},
        {"recommendation_key": "rec-mah-01", "status": "proposed", "notes": "x" * 2001},
        {"recommendation_key": "rec-mah-01", "status": "proposed", "recorded_by": str(STAFF_ID)},
    ],
)
def test_invalid_records_are_refused_before_the_database(staff, body):
    client, database, _ = staff(RecommendingDatabase())

    response = client.post(PATH, json=body, headers=SIGNED_IN)

    assert response.status_code == 422
    assert database.records == []


def test_the_notes_limit_counts_the_trimmed_text(staff):
    # 2000 characters plus surrounding spaces is accepted: the spaces are
    # trimmed first, and only the trimmed text is saved.
    client, database, _ = staff(RecommendingDatabase())

    response = client.post(
        PATH,
        json={"recommendation_key": "rec-mah-01", "status": "proposed", "notes": "  " + "x" * 2000 + "  "},
        headers=SIGNED_IN,
    )

    assert response.status_code == 201
    assert database.records[0].notes == "x" * 2000


def test_a_withdrawal_with_a_reason_is_saved(staff):
    client, database, _ = staff(RecommendingDatabase())

    response = client.post(
        PATH,
        json={"recommendation_key": "rec-mah-04", "status": "withdrawn", "notes": "Owner moved the tree."},
        headers=SIGNED_IN,
    )

    assert response.status_code == 201
    assert database.records[0].status == "withdrawn"


@pytest.mark.parametrize("status", ["pending_review", "rejected"])
def test_only_a_verified_report_takes_recommendations(staff, status):
    client, database, _ = staff(RecommendingDatabase(status=status))

    response = client.post(PATH, json={"recommendation_key": "rec-mah-01", "status": "proposed"}, headers=SIGNED_IN)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "report_not_verified"
    assert database.records == []


def test_an_unknown_report_is_404(staff):
    client, _, _ = staff(RecommendingDatabase())

    response = client.post(
        "/staff/reports/CITS-999999/recommendations",
        json={"recommendation_key": "rec-mah-01", "status": "proposed"},
        headers=SIGNED_IN,
    )

    assert response.status_code == 404


def test_only_signed_in_staff_can_record(staff):
    client, database, _ = staff(RecommendingDatabase())

    response = client.post(PATH, json={"recommendation_key": "rec-mah-01", "status": "proposed"})

    assert response.status_code == 401
    assert database.records == []


@pytest.mark.parametrize("method", ["put", "patch", "delete"])
def test_a_record_can_be_added_but_never_changed_or_deleted(staff, method):
    client, _, _ = staff(RecommendingDatabase())

    assert getattr(client, method)(PATH, headers=SIGNED_IN).status_code == 405


def test_database_outage_is_503_and_a_refusal_is_500(staff):
    down, _, _ = staff(RecommendingDatabase(error=DatabaseUnavailable()))
    refused, _, _ = staff(RecommendingDatabase(refuse=True))
    body = {"recommendation_key": "rec-mah-01", "status": "proposed"}

    first = down.post(PATH, json=body, headers=SIGNED_IN)
    second = refused.post(PATH, json=body, headers=SIGNED_IN)

    assert first.status_code == 503 and first.json()["error"]["code"] == "recommendation_unavailable"
    assert second.status_code == 500 and second.json()["error"]["code"] == "recommendation_not_saved"


def test_recording_is_logged_without_the_notes(staff, caplog):
    client, _, _ = staff(RecommendingDatabase())

    with caplog.at_level("INFO", logger="uvicorn.error"):
        client.post(
            PATH,
            json={"recommendation_key": "rec-mah-01", "status": "proposed", "notes": "Private note."},
            headers=SIGNED_IN,
        )

    assert f"Staff {STAFF_ID} recorded rec-mah-01 as proposed on report CITS-000021." in caplog.text
    assert "Private note." not in caplog.text


def test_the_api_list_matches_the_website_catalogue():
    """The titles in recommendations.py and lib/species-data.ts must match."""
    from pathlib import Path

    source = (Path(__file__).resolve().parents[2] / "lib" / "species-data.ts").read_text(encoding="utf-8")
    for key, title in RECOMMENDATIONS.items():
        assert f'id: "{key}",\n        title: "{title}",' in source
