# Event Ticket Booking System

A box-office event ticketing application built with FastAPI, SQLAlchemy 2, PostgreSQL, and React. Customers can register, sign in, search upcoming events by text, category, date range, and price range, book tickets with atomic seat checks, and cancel confirmed bookings before the event starts. Administrators can create, edit, and delete events and add seats. All money values use `Decimal`, timestamps are stored in UTC, and booking/cancellation time cutoffs use an injectable clock.

## Environment Variables

Copy `.env.example` to `.env` at the repository root:

```powershell
Copy-Item .env.example .env
```

| Variable | Description | Default in `.env.example` |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL connection URL for the app | `postgresql+psycopg://postgres@127.0.0.1:5432/event_booking` |
| `TEST_DATABASE_URL` | Separate PostgreSQL database for pytest | `postgresql+psycopg://postgres@127.0.0.1:5432/event_booking_test` |
| `JWT_SECRET` | Secret key used to sign JWT bearer tokens | `change-me-in-local-env-at-least-32-bytes` |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Bearer token lifetime in minutes | `60` |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:5173` |

## Local Setup

### Prerequisites

- Python 3.12+
- Node.js 20+ and npm
- PostgreSQL 16 running on `127.0.0.1:5432` with databases `event_booking` and `event_booking_test`:

```powershell
psql -h 127.0.0.1 -U postgres -c "CREATE DATABASE event_booking;"
psql -h 127.0.0.1 -U postgres -c "CREATE DATABASE event_booking_test;"
```

### Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\python.exe -m app.seed
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

Seeded accounts (`app.seed`):
- Admin: `admin@example.com` / `admin1234`
- Customer: `patron@example.com` / `patron1234`

### Frontend

In a second terminal:

```powershell
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173`. Vite proxies `/api` requests to `http://127.0.0.1:8000`.

## Running Tests and Linters

### Backend

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v --cov=app --cov-report=term-missing
.\.venv\Scripts\ruff.exe check .
```

### Frontend

```powershell
cd frontend
npm test -- --coverage
npm run lint
npm run build
```

## Test Report

### Backend (`pytest -v --cov=app --cov-report=term-missing`)

```text
============================= test session starts =============================
platform win32 -- Python 3.12.10, pytest-8.4.2, pluggy-1.7.0 -- C:\Users\ASUS\.gemini\antigravity\scratch\event-ticket-booking\backend\.venv\Scripts\python.exe
cachedir: .pytest_cache
rootdir: C:\Users\ASUS\.gemini\antigravity\scratch\event-ticket-booking\backend
configfile: pyproject.toml
testpaths: tests
plugins: anyio-4.16.0, cov-6.3.0
collecting ... collected 29 items

tests/test_auth.py::test_register_creates_user_hashes_password_and_rejects_duplicate_email PASSED [  3%]
tests/test_auth.py::test_login_returns_jwt_and_rejects_bad_credentials_ambiguously PASSED [  6%]
tests/test_auth.py::test_current_user_requires_valid_bearer_token PASSED [ 10%]
tests/test_auth.py::test_admin_guard_rejects_non_admin_with_403 PASSED   [ 13%]
tests/test_bookings.py::test_valid_booking_creates_record_and_decreases_seats PASSED [ 17%]
tests/test_bookings.py::test_booking_rejects_invalid_ticket_counts_without_changing_seats PASSED [ 20%]
tests/test_bookings.py::test_booking_more_seats_than_available_is_rejected_and_seats_unchanged PASSED [ 24%]
tests/test_bookings.py::test_booking_already_started_event_is_rejected PASSED [ 27%]
tests/test_bookings.py::test_booking_keeps_price_at_booking_time_after_event_price_update PASSED [ 31%]
tests/test_bookings.py::test_concurrent_bookings_for_last_seats_never_oversell PASSED [ 34%]
tests/test_bookings.py::test_list_my_bookings_returns_only_caller_bookings PASSED [ 37%]
tests/test_bookings.py::test_only_booking_owner_can_cancel PASSED        [ 41%]
tests/test_bookings.py::test_cannot_cancel_booking_after_event_starts PASSED [ 44%]
tests/test_bookings.py::test_cannot_cancel_booking_twice PASSED          [ 48%]
tests/test_bookings.py::test_cancel_returns_tickets_to_seats_available PASSED [ 51%]
tests/test_events.py::test_admin_creates_event_and_non_admin_gets_403 PASSED [ 55%]
tests/test_events.py::test_duplicate_event_code_on_create_gives_409 PASSED [ 58%]
tests/test_events.py::test_duplicate_event_code_on_update_gives_409 PASSED [ 62%]
tests/test_events.py::test_list_events_returns_only_upcoming_ordered_by_starts_at PASSED [ 65%]
tests/test_events.py::test_search_events_by_partial_name PASSED          [ 68%]
tests/test_events.py::test_search_events_by_partial_venue PASSED         [ 72%]
tests/test_events.py::test_search_events_by_category PASSED              [ 75%]
tests/test_events.py::test_search_events_by_date_range PASSED            [ 79%]
tests/test_events.py::test_search_events_by_price_range PASSED           [ 82%]
tests/test_events.py::test_search_events_combines_all_filters PASSED     [ 86%]
tests/test_events.py::test_admin_updates_event_and_returns_404_when_missing PASSED [ 89%]
tests/test_events.py::test_admin_deletes_event_and_returns_404_when_missing PASSED [ 93%]
tests/test_events.py::test_admin_adds_seats_and_rejects_non_positive_integers PASSED [ 96%]
tests/test_events.py::test_search_events_by_q_matches_name_or_venue PASSED [100%]

=============================== tests coverage ================================
______________ coverage: platform win32, python 3.12.10-final-0 _______________

Name                 Stmts   Miss  Cover   Missing
--------------------------------------------------
app\__init__.py          0      0   100%
app\auth.py             97      7    93%   99, 103-104, 108, 139-141
app\bookings.py         80      2    98%   81, 150
app\clock.py             7      0   100%
app\config.py           15      0   100%
app\database.py         13      4    69%   18-22
app\events.py          131      4    97%   34, 88-90
app\main.py             40      3    92%   39-40, 54
app\main_errors.py       9      0   100%
app\seed.py             21     21     0%   1-93
--------------------------------------------------
TOTAL                  413     41    90%
======================= 29 passed, 1 warning in 41.92s ========================
```

### Frontend (`npm test -- --coverage`)

```text
> event-ticket-booking-frontend@0.1.0 test
> vitest run --coverage


 RUN  v3.2.4 C:/Users/ASUS/.gemini/antigravity/scratch/event-ticket-booking/frontend
      Coverage enabled with v8

 ✓ src/BookingsPage.test.tsx (2 tests) 759ms
   ✓ My Bookings page > shows Cancel only on confirmed upcoming bookings and updates status on cancel  696ms
 ✓ src/AuthPages.test.tsx (2 tests) 1956ms
   ✓ Auth pages and token handling > logs in, stores token, and sends bearer header on subsequent requests  1140ms
   ✓ Auth pages and token handling > shows server error message on failed registration  810ms
 ✓ src/EventsPage.test.tsx (5 tests) 2338ms
   ✓ Events list > renders upcoming event ticket stubs with code, venue, price, and seats  435ms
   ✓ Events list > submits text, category, date range, and price range filters to the API  1301ms
   ✓ Events list > steps ticket quantity, books tickets, and disables Book with reason when sold out or started  351ms
 ✓ src/AdminPage.test.tsx (2 tests) 3602ms
   ✓ Admin page > creates, edits, adds seats to, and deletes an event  3546ms

 Test Files  4 passed (4)
      Tests  11 passed (11)

 % Coverage report from v8
------------------|---------|----------|---------|---------|--------------------
File              | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s  
------------------|---------|----------|---------|---------|--------------------
All files         |   91.71 |     85.4 |   90.14 |   91.71 |                    
 AdminPage.tsx    |   90.12 |       85 |   94.44 |   90.12 | ...402-404,434-436 
 App.tsx          |   95.91 |      100 |      50 |   95.91 | 21,32-34           
 AuthPages.tsx    |   94.91 |    77.77 |     100 |   94.91 | 26,45-50,117-119   
 BookingsPage.tsx |   80.23 |    85.36 |      75 |   80.23 | ...,90-102,157-162 
 EventsPage.tsx   |   96.82 |       84 |    87.5 |   96.82 | 82-84,112-118,341  
 api.ts           |   95.76 |    89.74 |   94.11 |   95.76 | 37-38,63,65-66     
 format.ts        |     100 |       80 |     100 |     100 | 18                 
 main.tsx         |       0 |        0 |       0 |       0 | 1-10               
------------------|---------|----------|---------|---------|--------------------
```

## My AI Usage

## Screenshots
