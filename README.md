# MediBook Hospital Appointment System

MediBook is a full-stack hospital appointment application with a responsive React/Vite/Tailwind frontend and a Node/Express/MongoDB API. Patients can find clinicians, request and manage appointments, and review their care history. Doctors can manage availability and appointment requests after administrator approval. Administrators manage users, clinician verification, hospitals, departments, appointments, and analytics.

The application also includes Razorpay checkout, in-app notifications, encrypted medical-record storage, patient reviews, and a Gemini-powered hospital-information assistant. The assistant is restricted to public hospital/department information and appointment navigation; it does not diagnose, triage, or recommend treatment.

## Requirements

- Node.js 20 or newer
- MongoDB 6+ (local or MongoDB Atlas)
- Razorpay test/live credentials for online payments (optional)
- Gemini API key for AI chat (optional)

## Local installation

1. Start MongoDB locally or create an Atlas database. For Atlas, create a database user and allow the development IP address.
2. Configure and start the API:

   ```powershell
   cd backend
   Copy-Item .env.example .env
   npm install
   ```

   Set `MONGODB_URI`, a random `JWT_SECRET` with at least 32 characters, `ADMIN_EMAIL`, and a strong `ADMIN_PASSWORD` in `backend/.env`. `CLIENT_ORIGIN` is a comma-separated list of exact frontend origins; do not include paths. Enable optional integrations by setting `GEMINI_API_KEY` and Razorpay credentials.

   Generate an AES-256-GCM key for medical records:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

   Set it as `MEDICAL_RECORD_ENCRYPTION_KEY`. Back this key up securely; encrypted records cannot be recovered if it is lost.

   ```powershell
   npm run seed
   npm run dev
   ```

   The API listens on `http://localhost:4000`. The seed script creates a local development hospital, departments, sample clinicians, and availability. Set `DOCTOR_PASSWORD` before seeding if clinician login accounts are needed. Do not use the development seed accounts or sample records in production. The administrator account is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

3. In another terminal, configure and run the frontend:

   ```powershell
   cd frontend
   Copy-Item .env.example .env
   npm install
   npm run dev
   ```

   Open `http://localhost:5173`. Vite proxies `/api` to the local API, so `VITE_API_URL` can remain blank. For a separately hosted API, set `VITE_API_URL` to its origin, such as `https://medibook-api.onrender.com` (no `/api` suffix).

## Environment variables

| Variable | Service | Description |
| --- | --- | --- |
| `MONGODB_URI` | Backend | MongoDB connection string |
| `DB_NAME` | Backend | Optional MongoDB database name override, useful when the URI has no database path |
| `JWT_SECRET` | Backend | Random signing key (32+ characters) |
| `JWT_EXPIRES_IN` | Backend | JWT lifetime; defaults to `1d` |
| `CLIENT_ORIGIN` | Backend | Exact comma-separated frontend origins |
| `DNS_SERVERS` | Backend | Optional comma-separated DNS servers for SRV/MongoDB Atlas resolution |
| `PORT`, `NODE_ENV` | Backend | Runtime port and environment |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Backend | Initial administrator created by the seed command |
| `DOCTOR_PASSWORD` | Backend | Optional password for local seeded doctors |
| `MEDICAL_RECORD_ENCRYPTION_KEY` | Backend | Base64-encoded 32-byte encryption key |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Backend | Payment credentials; never expose the secret to the frontend |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Backend | Optional assistant integration |
| `VITE_API_URL` | Frontend | Backend origin; blank uses the local Vite proxy |

`backend/.env.example` and `frontend/.env.example` are templates. Keep real credentials in local ignored `.env` files or deployment environment settings; never commit them.

## API reference

Protected routes use `Authorization: Bearer <JWT>`. Registration allows patient and doctor accounts; administrators are provisioned from server environment variables. Doctor registrations remain private and unavailable in the directory until an administrator approves them.

| Method | Path | Access / purpose |
| --- | --- | --- |
| `GET` | `/` | Backend status |
| `GET` | `/api/health` | Readiness and MongoDB status (503 while disconnected) |
| `POST` | `/api/auth/register` | Public patient or doctor registration |
| `POST` | `/api/auth/login` | Public login |
| `GET` | `/api/auth/me`, `/api/auth/profile` | Current account/profile |
| `PATCH` | `/api/auth/me` | Update account and patient details |
| `GET` | `/api/doctors`, `/api/doctors/:id` | Approved clinician directory/profile |
| `GET` | `/api/specializations` | Active specialization catalog |
| `GET` | `/api/doctors/:id/availability?from=YYYY-MM-DD&to=YYYY-MM-DD` | Public availability lookup |
| `GET`, `PATCH` | `/api/doctors/me` | Doctor profile |
| `POST` | `/api/doctors/:id/availability` | Doctor’s own or admin-managed availability |
| `GET` | `/api/hospitals`, `/api/departments` | Active hospital/department directory; public contact fields appear only after admin verification |
| `POST` | `/api/newsletter`, `/api/newsletter/unsubscribe` | Save an opted-in newsletter address or remove its subscription (rate limited) |
| `POST` | `/api/appointments` | Patient requests a slot |
| `GET` | `/api/appointments/me` | Patient’s, doctor’s, or admin’s appointments |
| `PATCH` | `/api/appointments/:id/status` | Doctor/admin accepts or rejects a pending request |
| `PATCH` | `/api/appointments/:id/cancel` | Patient/admin cancels an active appointment |
| `PATCH` | `/api/appointments/:id/reschedule` | Patient reschedules to an available slot |
| `PATCH` | `/api/appointments/:id/complete` | Assigned doctor/admin completes a confirmed visit |
| `GET` | `/api/notifications` | Current user’s notifications |
| `PATCH` | `/api/notifications/:id/read` | Mark own notification as read |
| `POST` | `/api/payments/order`, `/api/payments/verify` | Patient payment order and signature verification |
| `GET`, `POST` | `/api/medical-records` | Read own records or add a record for a completed visit (doctor/admin) |
| `POST` | `/api/reviews` | Patient review for a completed visit |
| `GET` | `/api/admin/analytics`, `/api/admin/users`, `/api/admin/doctors`, `/api/admin/specializations`, `/api/admin/hospitals`, `/api/admin/newsletter` | Admin analytics, accounts, clinicians, contact settings, and saved newsletter subscriptions |
| `POST`, `PATCH` | `/api/admin/hospitals`, `/api/admin/departments`, `/api/admin/doctors`, `/api/admin/specializations` | Admin CRUD for care locations, departments, clinicians, and specializations |
| `PATCH` | `/api/admin/doctors/:id/approval` | Admin approves or rejects clinician registration |
| `PATCH` | `/api/admin/users/:id/status` | Admin activates/deactivates a user |

All API responses use JSON. Validation errors return `400`; unauthenticated requests return `401`; role/ownership failures return `403`; missing resources return `404`; duplicate account or slot conflicts return `409`. Appointment slots are reserved atomically and protected by a unique active-slot index. Rejections and cancellations release the slot.

Newsletter signup accepts `POST /api/newsletter` with `{ "email": "person@example.com", "consent": true }`; consent is required and the route is rate limited. To withdraw, send `POST /api/newsletter/unsubscribe` with `{ "email": "person@example.com" }`. The service records opt-ins but does not deliver email without a configured mailing provider. Administrators can edit hospital phone, email, emergency phone, working hours, address, and HTTPS social URLs through `PATCH /api/admin/hospitals/:id`; public APIs omit these fields until `contactDetailsVerified` is explicitly set to `true`.

## Tests and quality checks

```powershell
cd backend
npm test

cd ..\frontend
npm run lint
npm run build
```

The backend tests cover model/index constraints, registration validation, appointment statuses, and hospital-time calculations. Run these checks after changes and before deployment.

## GitHub and Render deployment

1. Push the project to a GitHub repository. Review staged files and confirm that `.env` files, API keys, database credentials, and generated production assets are not committed.
2. Create a MongoDB Atlas production database. Use a dedicated least-privilege database user, restrict network access where possible, and enable backups.
3. In Render, create a **Web Service** connected to the repository:
   - Root directory: `backend`
   - Runtime: Node
   - Build command: `npm ci --omit=dev`
   - Start command: `npm start`
   - Add `MONGODB_URI`, `JWT_SECRET`, `NODE_ENV=production`, `CLIENT_ORIGIN`, and any required integration credentials as environment variables. Set `DB_NAME` only if the database name is not already in the URI.
4. Create a Render **Static Site** connected to the same repository:
   - Root directory: `frontend`
   - Build command: `npm ci --include=dev && npm run build`
   - Publish directory: `dist`
   - Set `VITE_API_URL` to the backend service origin (without `/api`) before building.
   - Add a rewrite from `/*` to `/index.html` with status `200` for client-side routes.
5. Add the exact static-site origin, including `https://`, to backend `CLIENT_ORIGIN`. If using a custom domain, add that origin too. Multiple values are comma-separated; do not use wildcards. Save environment changes and redeploy both services.
6. Confirm `https://<backend-origin>/api/health` reports a connected database, then test patient registration, doctor application/approval, booking, appointment acceptance/rejection, and cancellation on the deployed frontend.

Use HTTPS, strong unique secrets, production payment keys only on the backend, restricted MongoDB access, and a secure backup plan. If a credential was ever committed, rotate it immediately. Configure payment-provider webhooks separately if asynchronous payment reconciliation is required.

Notifications are currently in-app; email/SMS delivery requires a provider. The 30-day forecast is a historical average, not a clinical prediction. Healthcare operators remain responsible for applicable privacy, retention, access-control, and regulatory requirements.

The public footer and Contact page show hospital contact and social details only after an administrator marks them verified in the dashboard. Newsletter opt-ins are stored in MongoDB with consent timestamps and can be removed from the signup form; this deployment does not send newsletter emails until a delivery provider is configured. The FAQ, terms, privacy, and cookie pages provide product information and should be reviewed and customized by the hospital operator before production.
