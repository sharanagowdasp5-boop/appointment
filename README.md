# MediBook AI

MediBook is a healthcare appointment-booking starter with a responsive React/Tailwind frontend and a Node/Express/MongoDB API. It includes patient registration, a live doctor directory, appointment scheduling and cancellation/rescheduling, doctor/admin workspaces, Razorpay checkout, in-app notifications, encrypted medical-record storage, reviews, and a Gemini-powered hospital-information assistant.

The assistant is restricted to public hospital/department information and appointment navigation. It does not diagnose, triage, or recommend treatment. Voice input uses the browser Web Speech API when available.

## Requirements

- Node.js 20 or newer
- MongoDB 6+ (local or MongoDB Atlas)
- A Razorpay test/live key pair for checkout (optional for browsing and booking)
- A Gemini API key for AI chat (optional; the assistant returns an explicit unavailable message without it)

## Run locally

1. Start MongoDB, or create a MongoDB Atlas database and allow your development IP.
2. Configure and start the API:

   ```powershell
   cd backend
   Copy-Item .env.example .env
   ```

   Edit `backend/.env` and set `MONGODB_URI`, a random `JWT_SECRET` of at least 32 characters, `ADMIN_EMAIL`, and a strong `ADMIN_PASSWORD`. Add `GEMINI_API_KEY` and Razorpay test credentials to enable those integrations.

   To generate a key for AES-256-GCM medical-record encryption, run:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

   Put the result in `MEDICAL_RECORD_ENCRYPTION_KEY`. Keep this key private and back it up separately; records encrypted with a lost key cannot be recovered.

   ```powershell
   npm install
   npm run seed
   npm run dev
   ```

   The API listens on `http://localhost:4000`. `npm run seed` creates the demo hospital, departments, doctors, and three weeks of appointment slots. Set `DOCTOR_PASSWORD` in `.env` before seeding if you want the seed doctors to have clinician logins. The admin account is created from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

3. In a separate terminal, install and start the frontend:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

   Open the Vite URL (normally `http://localhost:5173`). The Vite dev server proxies `/api` to port 4000. For a different API origin, set `VITE_API_URL` in `frontend/.env`.

## Main API routes

| Area | Routes |
| --- | --- |
| Health | `GET /api/health` |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Directory | `GET /api/doctors`, `GET /api/doctors/:id`, `GET /api/doctors/:id/availability`, `GET /api/hospitals`, `GET /api/departments` |
| Availability | `POST /api/doctors/:id/availability` (doctor/admin) |
| Appointments | `POST /api/appointments`, `GET /api/appointments/me`, `PATCH /api/appointments/:id/cancel`, `PATCH /api/appointments/:id/reschedule` |
| Payments | `POST /api/payments/order`, `POST /api/payments/verify` |
| Notifications | `GET /api/notifications`, `PATCH /api/notifications/:id/read` |
| AI assistant | `POST /api/assistant/chat` |
| Records/reviews | `GET/POST /api/medical-records`, `POST /api/reviews` |
| Admin | `GET /api/admin/analytics`, `GET /api/admin/users`, hospital/department/doctor management routes |

Protected endpoints require `Authorization: Bearer <JWT>`. Patient routes are owner-scoped; doctors can manage their own availability and view their appointments; administrative routes require the admin role. Appointment creation reserves an availability slot atomically and also has a unique active-slot index to prevent concurrent double-booking.

## Tests and production deployment

Run API tests with `cd backend; npm test`, frontend production validation with `cd frontend; npm run build`, and lint with `cd frontend; npm run lint`.

For deployment, host MongoDB on Atlas, deploy `backend` to a Node 20 service, and deploy `frontend` to a static hosting service. Set the API environment variables in the backend host, set `CLIENT_ORIGIN` to the exact deployed frontend origin, and set `VITE_API_URL` to the deployed API origin before building the frontend. Enforce HTTPS, use production Razorpay keys only on the backend, rotate secrets, configure database backups and access controls, and never commit `.env` files. Razorpay webhooks should be configured in the payment provider dashboard for robust asynchronous payment reconciliation.

Notifications are currently persisted in-app; email/SMS delivery requires a provider and credentials. Forecasting is an explainable 30-day historical-average baseline, not a clinical prediction. Medical records are encrypted at rest by the application when `MEDICAL_RECORD_ENCRYPTION_KEY` is configured; production operators must secure that key independently.
