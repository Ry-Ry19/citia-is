# CITIA-IS system architecture

CITIA-IS (Community-Driven Invasive Tree Identification and Recommendation
Management Information System) helps CENRO Iligan City find and manage Big-leaf
Mahogany (*Swietenia macrophylla*) in three study areas: Palao Medical,
Dalipuga and NPC Area.

This document describes how the system is built, as of 28 November 2026.

---

## 1. Overview

The system has three tiers:

| Tier | Technology | Job |
| --- | --- | --- |
| **Presentation** | Next.js 16 (React 19, Tailwind CSS v4) | The public website and the CENRO staff portal |
| **Application** | FastAPI (Python 3.12) | Checks photos, runs the AI, saves reports, enforces staff rules |
| **Data** | Supabase: PostgreSQL, Storage, Auth | Stores reports, photos and staff accounts |

There are two kinds of users:

- **Community members**: no account. They identify a leaf and send a
  sighting report.
- **CENRO staff**: signed in. They review reports, record decisions and
  Management Recommendations, and watch the map.

```mermaid
flowchart LR
  subgraph Users
    C[Community member<br/>phone browser]
    S[CENRO staff<br/>browser]
  end

  subgraph Next["Next.js website"]
    PUB[Public pages<br/>/ · /identify · /report · /species]
    ADM[Staff portal<br/>/admin/*<br/>server components + server actions]
    PROXY[proxy.ts<br/>route guard]
  end

  subgraph API["FastAPI backend"]
    CL["/classify"]
    RP["/reports"]
    ST["/staff/*"]
    AI[YOLOv8n-cls classifier]
  end

  subgraph Supabase
    AUTH[Auth<br/>staff accounts]
    DB[(PostgreSQL<br/>citia schema)]
    BUCKET[(Storage<br/>sighting-photos, private)]
  end

  OSM[OpenStreetMap<br/>tiles + Nominatim]

  C --> PUB
  PUB -- photo --> CL
  PUB -- report + photo --> RP
  PUB -- map tiles, place search --> OSM
  S --> PROXY --> ADM
  ADM -- sign in --> AUTH
  ADM -- "access token (server only)" --> ST
  CL --> AI
  RP --> AI
  RP --> DB
  RP --> BUCKET
  ST -- verify token --> AUTH
  ST --> DB
  ST --> BUCKET
```

---

## 2. Presentation tier: the Next.js website

### 2.1 Public pages (no sign-in)

| Route | What it does | Main files |
| --- | --- | --- |
| `/` | Landing page: what Mahogany is, why it matters, how to report | `components/landing/*` |
| `/identify` | Take or upload a leaf photo; shows the AI result | `components/identify/camera-scanner.tsx`, `lib/classify-api.ts` |
| `/report` | Report a Sighting form: photo, study area, map pin, GPS, notes | `components/report-form.tsx`, `components/report-location-map.tsx`, `lib/report-api.ts` |
| `/species` | Species guide: how to recognise Mahogany and similar trees | `app/species/page.tsx` |

These pages call the FastAPI backend **directly from the browser**
(`NEXT_PUBLIC_API_URL`). The backend allows this through its CORS
setting.

Two small helpers support them:

- `lib/sighting-photo-store.ts` passes the scanner's photo to the report form through the browser's IndexedDB.
- `lib/place-search.ts` searches places with OpenStreetMap Nominatim, at most once per second.

### 2.2 Staff portal (`/admin`, signed in)

| Route | What it does |
| --- | --- |
| `/admin/login`, `/admin/forgot-password`, `/admin/update-password` | Sign in and reset a password by email |
| `/admin` | Dashboard: totals per status and study area, recent reports and decisions |
| `/admin/reports` | Reports Queue: filters, search and pages |
| `/admin/reports/[id]` | One report: photo, AI suggestion, reporter, review decision, Management Recommendations |
| `/admin/monitoring` | Leaflet map of reports beside a synced list |
| `/admin/species` | Staff species reference |
| `/admin/audit` | Audit Log of every review decision |
| `/admin/users` | Staff list, administrators only |

How the portal is built:

- **Server components** load the data. They run on the Next.js server,
  read the staff session, and call the API with the staff member's access
  token (`lib/staff-reports-api.ts`). **The token never reaches the browser.**
- **Server actions** (`app/admin/actions.ts`) handle every form:
  - sign-in and sign-out
  - password reset
  - recording a review
  - recording a recommendation
- **Photos** are fetched through `app/admin/reports/[id]/photo/route.ts`. The
  browser never gets a link to the storage bucket.
- **Filters** are kept in the page address (for example
  `?status=pending_review&page=2`), so a filtered view can be bookmarked.
- **`proxy.ts`** (Next 16's name for middleware):
  - refreshes the Supabase session cookies
  - sends signed-out visitors to the sign-in page

  It is only the first guard. Every page and action checks the session again (`lib/admin-session.ts`).

### 2.3 Design system

The design is called "Learn the leaf". Its colour tokens are defined in
`app/globals.css`:

- Canopy `#1f4d33`
- Underside `#edf2ea`
- Heartwood `#7b2d26`

There are light and dark themes. The font is Archivo, loaded with
`next/font`. The shared parts are shadcn/ui components in
`components/ui/` and the status badge in
`components/common/status-badge.tsx`.

---

## 3. Application tier: the FastAPI backend

Folder: `backend/`.

| File | Responsibility |
| --- | --- |
| `main.py` | Creates the app and defines every route |
| `config.py` | Reads settings from `backend/.env` (validated with Pydantic) |
| `images.py`, `upload_limits.py` | Checks uploads: real image, allowed type, up to 10 MB |
| `classifier.py` | Loads the YOLOv8n-cls model and turns its output into a label and confidence |
| `reports.py` | Checks and saves a sighting report |
| `storage.py` | Uploads and downloads photos (Supabase Storage, S3 protocol) |
| `auth.py` | Verifies staff access tokens (ES256 signatures, Supabase public keys) |
| `database.py` | Every SQL statement and the connection pool |
| `staff_reports.py` | Request and reply shapes for staff endpoints |
| `recommendations.py` | The four Mahogany recommendations and their statuses |
| `errors.py` | One error format: `{ "error": { "code", "message" } }` |

### 3.1 Endpoints

| Method and path | Who | Purpose |
| --- | --- | --- |
| `GET /health` | Anyone | Is the API up? Is the model loaded? Is the database reachable? |
| `POST /classify` | Anyone | Classify one leaf photo (nothing is saved) |
| `POST /reports` | Anyone | Save a sighting report with its photo and AI result |
| `GET /staff/me` | Staff | Is this token an active staff member? |
| `GET /staff/dashboard` | Staff | Dashboard figures |
| `GET /staff/reports` | Staff | Reports list (filters, search, pages) |
| `GET /staff/reports/{ref}` | Staff | One report in full (opening it is logged) |
| `GET /staff/reports/{ref}/photo` | Staff | The report's photo, never cached |
| `POST /staff/reports/{ref}/reviews` | Staff | Add a review decision |
| `POST /staff/reports/{ref}/recommendations` | Staff | Add a recommendation status (verified reports only) |
| `GET /staff/reviews` | Staff | Audit log |
| `GET /staff/members` | Administrators | Staff list |

### 3.2 The AI classifier

- **Model:** YOLOv8n-cls, an image **classification** model. It gives
  one label per photo and draws no boxes.
- **Classes:** `Mahogany`, `Non-Mahogany`, `Non-Tree`.
- **Low confidence:** a result under 70% (`low_confidence_threshold`) is
  marked low-confidence, and staff are told to check it carefully.
- **Status:** the trained weights do not exist yet. Until
  `backend/models/mahogany_cls.pt` and `MODEL_VERSION` are set,
  `/classify` answers "AI unavailable". A report is still saved, marked
  "Not classified". See `MODEL_TRAINING.md`.

---

## 4. Data tier: Supabase

### 4.1 Database (`citia` schema)

The schema is in `backend/migrations/0001_citia_initial_schema.sql`.

```mermaid
erDiagram
  staff_profiles ||--o{ report_reviews : "reviewed_by"
  staff_profiles ||--o{ sighting_recommendations : "recorded_by"
  sighting_reports ||--|| sighting_photos : "has"
  sighting_photos ||--o{ ai_classifications : "classified as"
  sighting_reports ||--o{ report_reviews : "history"
  sighting_reports ||--o{ sighting_recommendations : "history"
```

| Table | Holds |
| --- | --- |
| `staff_profiles` | CENRO staff: name, role (`administrator` or `cenro_staff`), active or disabled. Linked to a Supabase Auth user |
| `sighting_reports` | One community report: reference number (`CITS-000021`), study area, location, notes, reporter details, current review status |
| `sighting_photos` | The photo's storage path, type and size (one per report) |
| `ai_classifications` | The AI result for a photo: outcome, label, confidence, model version |
| `report_reviews` | Every review decision, never changed. A trigger (`apply_review`) copies the newest decision into the report's status |
| `sighting_recommendations` | Every Management Recommendation status, never changed. The newest per recommendation is the current one |

There is also a view, `report_overview`, which joins a report with its
latest AI result for the lists.

### 4.2 Photo storage

- Photos are kept in the **private** bucket `sighting-photos`.
- The backend writes and reads them with S3 credentials.
- Staff see a photo only through the staff photo route.

### 4.3 Staff accounts

- **Supabase Auth** holds staff emails and passwords.
- Password-reset emails are sent through the project's own SMTP account.
- A person is staff only if they also have an **active** row in
  `staff_profiles`.
- Staff are added and disabled in the Supabase Dashboard, never from the
  website.

---

## 5. Main data flows

### 5.1 Identify a tree

```mermaid
sequenceDiagram
  participant B as Browser (/identify)
  participant A as FastAPI
  participant M as Classifier
  B->>A: POST /classify (photo)
  A->>A: check size and that it is a real image
  A->>M: predict
  M-->>A: label + confidence
  A-->>B: Mahogany 94.8% (or "AI unavailable")
```

Nothing is saved. The reporter can then continue to the report form; the
photo is handed over in the browser (IndexedDB).

### 5.2 Report a sighting

```mermaid
sequenceDiagram
  participant B as Browser (/report)
  participant A as FastAPI
  participant S as Storage
  participant D as PostgreSQL
  B->>A: POST /reports (photo, study area, pin, notes, submission id)
  A->>A: validate fields and photo
  A->>A: classify the photo (if the model is loaded)
  A->>S: upload photo (private)
  A->>D: one transaction: report + photo + AI result
  D-->>A: reference number CITS-0000NN
  A-->>B: 201 + reference number
```

The submission id makes a retry safe: if the same submission arrives
twice, the first reference number is returned and nothing is duplicated.

### 5.3 Staff review

```mermaid
sequenceDiagram
  participant U as Staff browser
  participant N as Next.js server
  participant A as FastAPI
  participant D as PostgreSQL
  U->>N: open /admin/reports/CITS-000021
  N->>N: check staff session (cookie)
  N->>A: GET /staff/reports/CITS-000021 + Bearer token
  A->>A: verify token, check active staff profile
  A->>D: read report, reviews, recommendations
  A-->>N: report JSON
  N-->>U: rendered page
  U->>N: submit "Verify" (server action)
  N->>A: POST /staff/reports/CITS-000021/reviews
  A->>D: insert into report_reviews (reviewer from token)
  D->>D: trigger apply_review sets status = verified
  A-->>N: updated report
  N-->>U: page refreshed with the new history
```

Recording a Management Recommendation follows the same path, using
`POST …/recommendations`.

> **Note on the recommendation list.** A comment in the first migration
> (`backend/migrations/0001_citia_initial_schema.sql`) says no screen would
> write to `sighting_recommendations` until CENRO Iligan City confirmed the
> list. In Stage 17 the project owner approved a recording screen for staff
> before that confirmation. The safeguards: only the four approved
> recommendation keys (`rec-mah-01` to `rec-mah-04`) and four statuses can
> be saved, only on verified reports, and the page labels the list "Draft
> list, pending CENRO confirmation". The migration is left as it was
> applied. When CENRO confirms the list, the draft label is removed.

---

## 6. Security design

| Concern | How it is handled |
| --- | --- |
| Least privilege in the database | The API connects as `citia_api`. It may read, and may insert only certain columns. It cannot update or delete, so records cannot be changed through the system |
| Row Level Security | On for every table. Only `citia_api` has policies, and every other role is denied |
| Who did what | The reviewer or recorder is taken from the verified token, never from the form |
| Staff tokens | Verified with Supabase's public keys (ES256). They stay on the Next.js server and never reach browser JavaScript |
| Sessions | httpOnly cookies. The CITIA-IS sign-in lasts 8 hours, and every page and action checks it again |
| Personal details | Reporter name and contact appear only in the single-report reply. Lists, the dashboard and logs leave them out, and opening a report is logged by staff id |
| Photos | Private bucket, served through a staff-only route with `Cache-Control: private, no-store` |
| Uploads | Size limit, real-image check, and an allowed list of file types |
| Secrets | Kept only in `backend/.env` and `.env.local`, which are not in git. No service-role key is used anywhere |
| Errors | Short messages with a code. No stack traces, SQL or personal data |

---

## 7. External services (free tiers)

| Service | Used for |
| --- | --- |
| Supabase | Database, photo storage, staff sign-in |
| OpenStreetMap tiles | Map backgrounds (the credit line is shown) |
| OpenStreetMap Nominatim | Place search on the report form |
| Gmail SMTP (CITIA account) | Staff password-reset emails |

---

## 8. Configuration

The variable **names** are listed here; the values are never shared.

- **Website (`.env.local`):**
  - `NEXT_PUBLIC_API_URL`
  - the Supabase URL and public (anon) key
  - the session secret
- **Backend (`backend/.env`):**
  - database connection
  - S3 storage endpoint and keys
  - Supabase URL (for its public keys)
  - allowed origins (CORS)
  - model path and `MODEL_VERSION`
  - upload and confidence limits

---

## 9. Status

| Part | State |
| --- | --- |
| Website, staff portal, database, storage, sign-in | Built and tested on live data |
| Management Recommendations | Built; the list is a draft pending CENRO |
| AI model | Waiting for the dataset and training |
| Hosting | Runs locally; deployment not yet planned |
