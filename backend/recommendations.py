# backend/recommendations.py
#
# WHAT: The Management Recommendations CENRO staff can record against a
#   VERIFIED Mahogany sighting report, and the statuses each one can have.
#
# WHY HERE: the API decides which keys and titles are valid. The browser
#   only sends a key; the title saved with the record (title_snapshot)
#   always comes from this list, so a record cannot carry a made-up title.
#
# KEEP IN STEP WITH: lib/species-data.ts (the Mahogany entry's
#   managementRecommendations) and lib/admin-reports.ts
#   (RECOMMENDATION_CATALOGUE). The titles must match word for word.
#
# PROVISIONAL: the four recommendations and the four statuses are the
#   thesis team's draft. CENRO Iligan City has not yet confirmed them. A
#   change here only affects new records: old records keep the title they
#   were saved with.

from typing import Literal

RECOMMENDATIONS: dict[str, str] = {
    "rec-mah-01": "Field Verification of Community Sighting Reports",
    "rec-mah-02": "Surveillance of Volunteer Sapling Spread",
    "rec-mah-03": "Promote Native Species for Greening & Buffers",
    "rec-mah-04": "Administrative Assessment & Permitting Notice",
}

RecommendationKey = Literal["rec-mah-01", "rec-mah-02", "rec-mah-03", "rec-mah-04"]

# The same four values the database's recommendation_status_valid check
# allows.
RecommendationStatus = Literal["proposed", "in_progress", "completed", "withdrawn"]
