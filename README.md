# LostPet Link

LostPet Link connects people reporting missing pets with people who have found them. It includes a React/Vite client, Express REST API, MySQL persistence, secure JWT authentication, image uploads, heuristic match notifications, and an OpenStreetMap location picker.

## Requirements

- Node.js 20.19+ (Vite 8 requirement)
- MySQL 8+

## Set up MySQL

1. In MySQL, run `database/database.sql` to create the `lostpet_link` database and tables.
2. Copy `backend/.env.example` to `backend/.env` and set your MySQL credentials plus a long random `JWT_SECRET`.
3. Keep `DB_NAME=lostpet_link`. The API refuses to start without a configured JWT secret or a working database.

For an existing installation, run `database/migrations/20261208_admin_global_notifications.sql` and `database/migrations/20261208_found_status.sql` once before starting the updated API. The migrations add admin roles and notification support, then convert legacy `Reunited` report statuses to `Found` without deleting reports or changing their IDs and relationships. To grant dashboard access, set the intended account's role directly in MySQL, for example:

```sql
UPDATE lostpet_link.users SET role = 'admin' WHERE email = 'admin@example.com';
```

## Run locally

In two terminals from the project root:

```powershell
cd backend
npm install
npm run dev
```

```powershell
cd frontend
npm install
npm run dev
```

## Backend tests

From `backend`, run `npm test`. These tests use an in-memory fake database and do not connect to MySQL or modify database records.

The client uses `http://localhost:4000/api` by default. Override this in `frontend/.env` with `VITE_API_URL` if needed. The API listens on port 4000 and only accepts browser requests from the comma-separated origins in `CLIENT_ORIGIN`.

## Implemented functionality

- Register, sign in/out, profile, and protected dashboard.
- Create, edit, close, and delete lost/found reports; image upload accepts JPEG, PNG, and WebP files up to 5 MB.
- Public report search, filters, details, owner contact information, and recent-report statistics.
- Leaflet/OpenStreetMap map selection and browsing with Photon/OpenStreetMap location suggestions; selected coordinates are stored with reports. Search suggestions are debounced and attributed to Photon/OpenStreetMap.
- Explainable field-based lost/found match scores (not AI/image matching), persisted match pairs, in-app notifications, and Socket.IO notification events.
- Global persisted notifications for every registered user when a missing-pet report is submitted, with real-time updates and unread counts.
- Admin dashboard at `/admin` for database-backed user, missing/found report, and notification management. Admin API access verifies the account role against MySQL on every request.
- Missing reports marked `Found` appear in Found Reports and on the map while retaining their original report links and database records.
- REST API validation, parameterized SQL, bcrypt password hashes, JWT auth, upload validation, rate limiting, and Helmet headers.

No sample pets are inserted. The homepage, dashboard, report browser, map, and match views reflect API/database data and present empty or connection states when no records or backend configuration are available. Email/SMS delivery and image-similarity matching are not included; notifications are in-app and real-time while the browser is connected.
