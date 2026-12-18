# MediBook Hospital Appointment System

MediBook is a full-stack hospital appointment application with a responsive React/Vite/Tailwind frontend and a Node/Express/MongoDB API. Patients can search and sort clinicians, request and manage appointments, view scheduled visits in a calendar, export their visit list, keep family contact profiles, and review their care history. Approved doctors can manage appointment requests and dated availability, create encrypted clinical records and prescriptions for completed visits, and view verified payment totals and patient reviews. Administrators manage users, clinician verification, hospitals, departments, appointments, exports, and analytics.
Administrators can use `/admin` (also available at `/dashboard`). The `staff_admin` role is supported alongside the existing administrator roles; only server-provisioned accounts can use administrative APIs.
MediBook provides separate Super Admin, Hospital Admin, Receptionist, Nurse, Doctor, and Patient workspaces. Super Admin uses the Hospital Staff Portal sign-in selector; Hospital Admins, receptionists, and nurses are scoped to their assigned hospital. Nurses have operations-only access to appointments, admissions, beds, and emergency requests; they cannot access medical-record contents. Super Admin can configure Hospital Admin and Nurse role defaults, and Hospital Admins can adjust permissions only for nurses at their own hospital. This repository uses MongoDB/Mongoose rather than Supabase, so these permissions are enforced by the API and database queries; there is no Supabase schema or RLS migration.
The admin dashboard includes hospital bed inventories. Staff enter verified capacity and current occupancy per hospital; the dashboard computes availability and refreshes saved figures every 30 seconds. It is not connected to an external hospital information system, so figures must be updated by authorized staff.
Patients can search hospitals and review live room/bed availability, facilities, and verified contact details before submitting an admission request. Requests remain pending without reserving inventory. Authorized hospital staff review requests; approval atomically reserves a matching available bed, admission confirmation marks it occupied, and discharge releases it. Public availability returns aggregate counts, never occupied room or bed identifiers. Admins manage rooms, prices, facilities, images, and room-to-bed inventory from the role dashboards.
The doctor workspace uses database-backed appointment, review, and verified payment data. Doctors can review and search paginated appointments, manage a daily/weekly/monthly calendar, accept or decline requests, check in patients, start and complete consultations, record no-shows, cancel or reschedule with reasons, view authorized patient history, request follow-ups, and block availability dates. Slot changes are published through authenticated Socket.IO events with polling fallback. Availability is published for individual dates; recurring workweeks, video-call service, payout settlement, and AI-assisted clinical documentation are not connected. Prescriptions are stored as encrypted records and can be printed or saved as PDF through the browser.

The application also includes Razorpay checkout, in-app notification management, encrypted medical-record storage, patient reviews, and a Gemini-powered hospital-information assistant. Patients can add self-reported history, upload and organize PDF/JPEG/PNG reports in authenticated Cloudinary storage, and grant or revoke access for treating doctors. Previews and downloads use five-minute signed URLs. Doctors can access their own records and patient-shared records only for an assigned active care relationship. Administrators can monitor storage and access metadata without viewing clinical contents; the configured retention policy is manual with no automatic deletion. The assistant uses public hospital, department, doctor, and staff-reported bed data for care navigation. Signed-in patients’ appointment-status requests are resolved from their own records locally and are not sent to Gemini. It does not diagnose, triage, or recommend treatment.

The patient appointment dashboard includes an opt-in live location map, nearby hospital list, and doctor matches. GPS is requested only after the patient chooses to share it and continues until they stop tracking or leave the page; nearby matches use approved doctor/hospital records and actual open appointment slots. Distances are straight-line and travel-time figures are rough estimates, not live routing. OpenStreetMap provides map tiles and Google Maps opens directions externally. Hospital locations and emergency-department status must be entered by an administrator; no map or doctor data is fabricated.

Emergency assistance uses a local, non-diagnostic warning-sign check. Symptom text stays in the browser and is not sent or stored; the check is not medically reviewed, cannot assess every emergency, and must never delay calling local emergency services. The authenticated SOS action stores the submitted location in an emergency request and notifies the hospital team; it does not dispatch an ambulance. The emergency page can map configured facilities, order them by straight-line distance when location is shared, and open verified contacts or directions. Emergency phone links appear only when hospital contact details are verified. Doctor matches use transparent data-based ranking, not AI diagnosis or medical advice.

Administrators can monitor patient-shared emergency request locations on the dashboard map and update requests through acknowledged, in-progress, and closed states. The dashboard receives authenticated Socket.IO events with a 30-second polling fallback. These status changes are audit logged; they do not assign or dispatch an ambulance.

## Requirements

- Node.js 20.19 or newer
- MongoDB 6+ (local or MongoDB Atlas)
- Razorpay test/live credentials for online payments (optional)
- Gemini API key for AI chat (optional)

## Local installation

1. Start MongoDB locally or create an Atlas database. For Atlas, create a database user and allow the development IP address.
2. From the repository root, install dependencies and create the backend environment file if it does not already exist:

   ```powershell
   npm install
   if (-not (Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
   ```

   Set `MONGODB_URI`, a random `JWT_SECRET` with at least 32 characters, `ADMIN_EMAIL`, and a strong `ADMIN_PASSWORD` in `backend/.env`. For Atlas, use its connection string in this private environment file; never commit or paste it into source code. `CLIENT_ORIGIN` or `CLIENT_URL` accepts a comma-separated list of exact frontend origins; do not include paths. To enable doctor profile and medical document uploads, create a Cloudinary account and copy its cloud name, API key, and API secret from the Cloudinary dashboard into `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `backend/.env`. Keep the API secret on the backend only. Restart the backend after changing environment variables. Enable optional integrations by setting `GEMINI_API_KEY` and Razorpay credentials.

   Generate an AES-256-GCM key for medical records:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

   Set it as `MEDICAL_RECORD_ENCRYPTION_KEY`. Back this key up securely; encrypted records cannot be recovered if it is lost.

   From the `backend` directory, seed data if needed and start the API:

   ```powershell
   cd backend
   npm run seed
   npm run dev
   ```

   The API listens on `http://localhost:5000`. The seed script creates a local development hospital, departments, sample clinicians, and availability, and refuses to run when `NODE_ENV=production`. Set `DOCTOR_PASSWORD` before seeding if clinician login accounts are needed. Do not use the development seed accounts or sample records in production.
   To create or reset only the configured Super Admin account without adding sample data, run `npm run seed:admin`. Set `ADMIN_EMAIL` and a password of at least 16 characters containing uppercase, lowercase, a number, and a symbol. The command creates the `super_admin` role, upgrades an existing platform-admin alias, and refuses to change an existing hospital-admin, receptionist, or other non-platform account.
   To add 10 clearly labeled development doctors, 10 test patient accounts, and sample appointment availability, run `npm run seed:demo`. This command is idempotent and refuses to run with `NODE_ENV=production`. Demo doctors use the bundled local portraits; demo patients receive random, undisclosed passwords and cannot sign in.

3. In another terminal, start the frontend:

   ```powershell
   npm run dev:frontend
   ```

   Open `http://localhost:5173`. Vite proxies `/api` to the local API, so no frontend environment file is required for local development. For a separately hosted API, set `VITE_API_URL` in `frontend/.env.local` to its origin, such as `https://medibook-api.onrender.com` (no `/api` suffix).

Run both development servers together from the repository root with `npm run dev`, or start the backend separately with `npm run dev:backend`.

## Environment variables

| Variable | Service | Description |
| --- | --- | --- |
| `MONGODB_URI` | Backend | MongoDB connection string |
| `DB_NAME` | Backend | Optional MongoDB database name override; defaults to `medibook` when omitted from both `DB_NAME` and `MONGODB_URI` |
| `JWT_SECRET` | Backend | Random signing key (32+ characters) |
| `JWT_EXPIRES_IN` | Backend | JWT lifetime; defaults to `1d` |
| `CLIENT_ORIGIN`, `CLIENT_URL` | Backend | Exact comma-separated frontend origins |
| `DNS_SERVERS` | Backend | Optional comma-separated DNS servers for SRV/MongoDB Atlas resolution |
| `PORT`, `NODE_ENV` | Backend | Runtime port and environment |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Backend | Super Admin account created or reset by `npm run seed:admin` |
| `DOCTOR_PASSWORD` | Backend | Optional password for local seeded doctors |
| `MEDICAL_RECORD_ENCRYPTION_KEY` | Backend | Base64-encoded 32-byte encryption key |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Backend | Required for secure doctor profile image and medical document uploads; never expose these to the frontend |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Backend | Razorpay Standard Checkout credentials; use `rzp_test_` credentials for Test Mode and never expose the secret to the frontend |
| `RAZORPAY_WEBHOOK_SECRET` | Backend | Secret configured for the Razorpay webhook endpoint; keep it private |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Backend | Optional assistant integration |
| `VITE_API_URL` | Frontend | Backend origin; blank uses the local Vite proxy |

`backend/.env.example` is a local MongoDB template. Keep real credentials in the ignored `backend/.env` file or deployment environment settings; never commit them.

The Gemini integration reads `GEMINI_API_KEY` and `GEMINI_MODEL` only on the backend. It defaults to `gemini-3.5-flash-lite`; configure the same variables in the Render backend environment and restart/redeploy after changes. If a key has been shared or committed, revoke it and generate a replacement. The backend sends the key in the `x-goog-api-key` header and never returns it to the browser.

For Razorpay Test Mode, configure the test key ID and secret in `backend/.env`. Configure a Razorpay webhook for `/api/payments/webhook`, set its signing secret as `RAZORPAY_WEBHOOK_SECRET`, and subscribe to `payment.authorized`, `payment.captured`, `payment.failed`, `refund.processed`, and `refund.failed`. Checkout remains unavailable until both key values are configured. The webhook verifies Razorpay's signature against the original request body and deduplicates on a hash of that signed body to prevent replayed deliveries from duplicating or overwriting payment state.

## API reference

Protected routes use `Authorization: Bearer <JWT>`. Registration allows patient and doctor accounts; administrators are provisioned from server environment variables. Doctor registrations remain private and unavailable in the directory until an administrator approves them.

| Method | Path | Access / purpose |
| --- | --- | --- |
| `GET` | `/` | Backend status |
| `GET` | `/api/health` | Readiness with `success`, `message`, and MongoDB `database` status (503 while disconnected) |
| `POST` | `/api/auth/register` | Public patient or doctor registration |
| `POST` | `/api/auth/login` | Public login |
| `GET` | `/api/auth/me`, `/api/auth/profile` | Current account/profile |
| `PATCH` | `/api/auth/me` | Update account and patient details |
| `GET` | `/api/doctors`, `/api/doctors/:id` | Approved clinician directory/profile |
| `GET` | `/api/doctors/recommendations/nearby?latitude=...&longitude=...&speciality=...` | Patient-only nearby approved doctors with real open slots |
| `GET` | `/api/specializations` | Active specialization catalog |
| `GET` | `/api/doctors/:id/availability?from=YYYY-MM-DD&to=YYYY-MM-DD` | Public availability lookup |
| `GET`, `POST` | `/api/emergency/hospitals`, `/api/emergency/requests` | Emergency facility lookup and authenticated SOS request |
| `GET` | `/api/emergency/requests/me` | Current user’s emergency request history |
| `GET`, `PATCH` | `/api/emergency/requests`, `/api/emergency/requests/:id/status` | Staff-only emergency queue and validated status transitions; nurses see and update requests for their assigned hospital only |
| `GET`, `POST`, `DELETE` | `/api/family` | Patient-owned family contact profiles |
| `GET`, `PATCH` | `/api/doctors/me` | Doctor profile, including the configurable average consultation duration (5–120 minutes) |
| `GET` | `/api/doctors/me/dashboard` | Doctor-only all-time appointment/payment aggregates and seven-day appointment counts |
| `GET` | `/api/doctors/me/reviews` | Doctor’s latest patient reviews and total review count |
| `POST` | `/api/doctors/me/image` | Doctor uploads their own JPEG, PNG, or WebP profile image (5 MB max) |
| `POST` | `/api/doctors/:id/availability` | Doctor’s own or admin-managed availability and blocked dates |
| `GET` | `/api/hospitals`, `/api/departments` | Active hospital/department directory; public contact fields appear only after admin verification |
| `POST` | `/api/newsletter`, `/api/newsletter/unsubscribe` | Save an opted-in newsletter address or remove its subscription (rate limited) |
| `POST` | `/api/appointments` | Patient requests a slot |
| `GET` | `/api/appointments/me` | Paginated appointments with status, date, patient, and search filters |
| `GET` | `/api/appointments/queue/today` | Assigned doctor’s persistent daily queue, serving token, position, and wait estimates |
| `PATCH` | `/api/appointments/queue/today` | Doctor pauses or resumes today’s queue with `{ "isPaused": true }` |
| `POST` | `/api/appointments/queue/today/call-next` | Doctor calls the highest-priority checked-in patient when the queue is active |
| `GET` | `/api/appointments/:id/queue` | Patient-only live status for their own active appointment |
| `GET` | `/api/reception/dashboard` | Receptionist-only today's appointments and queue data for the assigned hospital |
| `GET` | `/api/reception/appointments/:id` | Verify an appointment at the assigned hospital for its local appointment date |
| `PATCH` | `/api/reception/appointments/:id/check-in` | Check in a confirmed in-person appointment and assign its queue token |
| `GET` | `/api/reception/cash-payments` | Receptionist-only pending cash payments at the assigned hospital |
| `PATCH` | `/api/appointments/:id/priority` | Doctor or authorized clinical admin records normal/urgent/emergency triage with a reason |
| `GET`, `POST` | `/api/patients/me/addresses` | Patient-owned saved addresses for appointment booking |
| `PATCH`, `DELETE` | `/api/patients/me/addresses/:addressId` | Update or remove one of the patient’s saved addresses |
| `GET` | `/api/appointments/:id/details` | Assigned doctor or authorized staff views appointment details and permitted patient history |
| `PATCH` | `/api/appointments/:id/status` | Doctor/admin advances an appointment through validated workflow statuses |
| `PATCH` | `/api/appointments/:id/cancel` | Patient/admin cancels an active appointment; assigned doctors must include a reason |
| `PATCH` | `/api/appointments/:id/reschedule` | Patient or assigned doctor reschedules to an available slot |
| `PATCH` | `/api/appointments/:id/complete` | Assigned doctor/admin completes an in-consultation visit |
| `POST` | `/api/appointments/:id/follow-up` | Assigned doctor requests a new pending follow-up appointment |
| `GET` | `/api/notifications` | Current user’s notifications |
| `PATCH` | `/api/notifications/:id/read` | Mark own notification as read |
| `GET` | `/api/payments/options` | Patient-only payment methods available from the backend configuration |
| `POST` | `/api/payments/order`, `/api/payments/verify` | Patient Razorpay order and server-side signature plus captured-payment verification |
| `POST` | `/api/payments/webhook` | Razorpay-signed payment and refund status updates |
| `POST` | `/api/payments/failure` | Record a failed payment only after confirming its state with Razorpay |
| `GET` | `/api/payments/me` | Patient-only payment history without provider identifiers |
| `GET` | `/api/payments/:id/receipt` | Patient-only receipt data for a verified, paid transaction |
| `POST` | `/api/payments/:id/refund` | Admin or hospital-admin requests a verified provider refund; cash refunds require separate confirmation |
| `GET` | `/api/admin/payments` | Authorized staff payment list, filters, and collection/refund summary |
| `PATCH` | `/api/admin/payments/:id/cash-collected` | Reception/admin confirms cash collection for an eligible appointment |
| `PATCH` | `/api/payments/:id/refund/confirm` | Authorized staff records completion of a pending cash refund |
| `GET`, `POST` | `/api/medical-records` | Patient record history; assigned doctors can query `?patientId=...` for their own and explicitly shared records; patients can add self-reported history |
| `POST` | `/api/medical-records/upload` | Patient upload or assigned doctor upload of PDF/JPEG/PNG (5 MB max), with category, description, and record date |
| `GET` | `/api/medical-records/share-options` | Patient-only list of active treating doctors eligible for record sharing |
| `PATCH` | `/api/medical-records/:id/share` | Patient grants or revokes a specific treating doctor's access to a record |
| `GET` | `/api/medical-records/:id/preview`, `/download` | Patient or explicitly authorized treating doctor; five-minute signed file access |
| `DELETE` | `/api/medical-records/:id` | Patient deletes a private file they personally uploaded |
| `GET` | `/api/admin/medical-records/overview` | Admin-only storage counts, upload-error metrics, manual-retention policy, and metadata-only access audit |
| `GET` | `/api/admin/permission-policies` | Super Admin lists configurable Hospital Admin and Nurse permission defaults |
| `PUT` | `/api/admin/permission-policies/:role` | Super Admin updates permission defaults within the role's enforced permission ceiling |
| `GET`, `PUT` | `/api/admin/users/:id/permissions` | Hospital Admin manages an assigned Nurse's permissions; cross-hospital staff records are not accessible |
| `POST` | `/api/admin/nurses` | Hospital Admin creates a Nurse account assigned to their own hospital |
| `POST` | `/api/reviews` | Patient review for a completed visit |
| `GET` | `/api/admin/analytics`, `/api/admin/users`, `/api/admin/doctors`, `/api/admin/specializations`, `/api/admin/hospitals`, `/api/admin/newsletter` | Admin analytics, accounts, clinicians, contact settings, and saved newsletter subscriptions |
| `GET` | `/api/admin/bed-availability` | Protected bed capacity and occupancy summary for configured hospitals |
| `GET` | `/api/beds`, `/api/beds/options` | Authenticated per-bed inventory, filtered status totals, and scoped hospital/department/filter options; receptionists, nurses, and hospital admins are restricted to their assigned hospital |
| `POST`, `PATCH` | `/api/beds`, `/api/beds/:id` | Admin or hospital-admin bed creation and detail/status updates; bed numbers are unique within each hospital |
| `POST` | `/api/beds/:id/assign`, `/api/beds/:id/discharge` | Admin, hospital-admin, or assigned-hospital receptionist/nurse changes between available/reserved and occupied/available; operations are audited |
| `GET` | `/api/admissions/hospitals`, `/api/admissions/hospitals/:id`, `/api/admissions/room-types` | Public directory of active, verified hospitals; filters include name/location, specialty, ownership, and hospital type, with paginated results, live bed/room counts, and doctors with actual open slots |
| `GET` | `/api/admissions/rooms` | Staff room inventory, scoped to the receptionist or hospital administrator's assigned hospital |
| `POST`, `PATCH` | `/api/admissions/rooms`, `/api/admissions/rooms/:id` | Admin/hospital-admin room creation and updates, including type, facilities, price, and status |
| `POST` | `/api/admissions/rooms/:id/image` | Admin/hospital-admin room image upload |
| `GET`, `POST` | `/api/admissions/bookings/me`, `/api/admissions/bookings` | Patient's own booking history/request creation; assigned-hospital nurses can review and operate admission requests without room-administration access |
| `PATCH` | `/api/admissions/bookings/:id/cancel` | Patient cancels their own eligible pending admission request |
| `GET` | `/api/admissions/bookings` | Staff admission queue with current matching-bed counts and hospital-scoped access |
| `PATCH` | `/api/admissions/bookings/:id/status` | Staff review or reject requests through validated status transitions |
| `POST` | `/api/admissions/bookings/:id/approve`, `/confirm`, `/discharge` | Staff allocates a bed on approval, confirms admission, and releases bed inventory on discharge |
| `GET` | `/api/admin/queues/live?date=YYYY-MM-DD` | Authorized staff overview of active daily queues across clinics |
| `PATCH` | `/api/admin/hospitals/:id/beds` | Update validated total, occupied, ICU, and emergency bed counts; changes are audited |
| `GET`, `POST` | `/api/admin/patients` | Search/paginate patient profiles or create a patient account |
| `GET` | `/api/admin/patients/:id` | Audited patient profile with appointment and payment history |
| `PATCH` | `/api/admin/patients/:id` | Update patient contact and demographic details |
| `GET` | `/api/admin/patients/export.csv` | Audited CSV export of patient directory fields |
| `GET` | `/api/admin/appointments` | Search and filter appointments by status, date range, and patient/doctor/hospital/ID |
| `GET` | `/api/admin/appointments/export.csv` | Audited CSV export using appointment search and filters; excludes medical-record contents |
| `PATCH` | `/api/admin/appointments/:id/status`, `/api/admin/appointments/:id/reschedule` | Advance appointment status through its workflow or move it to an available slot |
| `POST` | `/api/admin/hospitals/:id/image`, `/api/admin/hospitals/:id/gallery` | Upload/replace a hospital cover image or append a gallery image (JPEG, PNG, or WebP; 5 MB max) |
| `GET`, `POST` | `/api/admin/departments` | Hospital-scoped admin department list with doctor/appointment counts and department creation |
| `PATCH`, `DELETE` | `/api/admin/departments/:id` | Update department details/status or delete only after linked doctors, beds, and appointments are reassigned |
| `POST` | `/api/admin/departments/:id/image` | Upload or replace a JPEG, PNG, or WebP department image (5 MB max) |
| `POST`, `PATCH` | `/api/admin/hospitals`, `/api/admin/hospitals/:id` | System admins create hospitals; authorized admins update profiles, contact verification, ownership, facilities, and settings; hospital admins are scoped to their assigned hospital |
| `DELETE` | `/api/admin/hospitals/:id` | System-admin-only soft deactivation preserving appointments and audit history |
| `POST`, `PATCH` | `/api/admin/doctors`, `/api/admin/specializations` | Admin management for clinicians and specializations |
| `PATCH` | `/api/admin/doctors/:id/approval` | Admin approves or rejects clinician registration |
| `POST` | `/api/admin/doctors/:id/image` | Authorized admin uploads a doctor profile image (5 MB max) |
| `PATCH` | `/api/admin/users/:id/status` | Admin activates/deactivates a user |

All API responses use JSON. Validation errors return `400`; unauthenticated requests return `401`; role/ownership failures return `403`; missing resources return `404`; duplicate account or slot conflicts return `409`. Appointment slots are reserved atomically and protected by a unique active-slot index. Rejections, cancellations, and no-shows release the slot and cancel pending payment records; payments already verified as paid remain recorded and may require an authorized refund. Cash at Hospital stays pending until an authorized receptionist or staff member records collection. Appointment status and reschedule history is stored with each appointment. Clinic queue tokens are allocated atomically per doctor and calendar date, persist on appointment records, and are protected by a unique index. Queue order honors clinically recorded priority, then scheduled slot and token; only checked-in patients (and the current consultation) count toward wait estimates. Estimates are calculated from the doctor’s configured average duration and are hidden while the queue is paused. Queue changes publish authenticated Socket.IO events with the existing polling fallback, and patients receive in-app notifications when their turn approaches. No SMS or WhatsApp provider is configured, so external delivery is not claimed.

Administrators create receptionist accounts and assign each receptionist to an active hospital from the admin dashboard. Reception data and check-in are restricted to that hospital and its local appointment date. Confirmed in-person appointment slips include a QR code; reception can scan it in supported browsers or enter the appointment ID manually. Receptionists receive queue updates for their assigned hospital only.

Patient management records access to patient lists, profiles, exports, updates, and account status changes in `AuditLog`. The CSV export excludes medical-record contents and protects spreadsheet formula-like values. Patient accounts are deactivated rather than permanently deleted so appointment and audit history remain intact. Admin appointment status changes follow `pending → confirmed → checked-in → in-consultation → completed`; pending appointments may instead be rejected or cancelled, and confirmed appointments may be cancelled.

Newsletter signup accepts `POST /api/newsletter` with `{ "email": "person@example.com", "consent": true }`; consent is required and the route is rate limited. To withdraw, send `POST /api/newsletter/unsubscribe` with `{ "email": "person@example.com" }`. The service records opt-ins but does not deliver email without a configured mailing provider. Administrators can edit hospital phone, emergency phone, emergency-department status, email, working hours, address, and HTTPS social URLs through the hospital settings in the dashboard and `PATCH /api/admin/hospitals/:id`; public APIs omit contact fields until `contactDetailsVerified` is explicitly set to `true`. Existing map coordinates are preserved for directions but are no longer editable in the dashboard. Doctor images are stored in the `medibook/doctor-profiles` Cloudinary folder, hospital images in `medibook/hospital-images`, and department images in `medibook/department-images`; only JPEG, PNG, and WebP files up to 5 MB are accepted. Department assignment data is derived from each doctor’s existing department reference, while the admin response also exposes `departmentName`, `departmentImage`, `hospitalId`, `assignedDoctors`, `status`, and doctor/appointment counts without duplicating relationship data. Department removal is blocked while doctors, beds, or appointments still reference it.

## Tests and quality checks

```powershell
cd backend
npm test

cd ..\frontend
npm run lint
npm run build
```

The backend tests cover model/index constraints, registration validation, appointment and admission workflow transitions, competing booking approvals, patient privacy, public inventory privacy, and hospital-time calculations. MongoDB-backed admission allocation must use a deployment that supports transactions (such as an Atlas replica set).

## GitHub and Render deployment

1. Push the project to a GitHub repository. Review staged files and confirm that `.env` files, API keys, database credentials, and generated production assets are not committed.
2. Create a MongoDB Atlas production database. Use a dedicated least-privilege database user, restrict network access where possible, and enable backups.
3. In Render, create a **Web Service** connected to the repository:
   - Root directory: `backend`
   - Runtime: Node
   - Build command: `npm ci --omit=dev`
   - Start command: `npm start`
   - Add `MONGODB_URI`, `JWT_SECRET`, `NODE_ENV=production`, `CLIENT_ORIGIN`, and any required integration credentials as environment variables. Set `DB_NAME` (for example `medibook`, which is also the default when the URI has no database path) only if you want to override the database name. To provision the Super Admin, also add `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`, then run `npm run seed:admin` once from the Render Shell. Do not add the seed command to the service start command because it resets the password and invalidates existing sessions each time it runs.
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

## MediFlow AI & IoT Smart Hospital Extension

MediBook Care has been extended with the **MediFlow AI** smart hospital suite while keeping all existing appointment, registration, clinical record, and hospital admin workflows intact:

- **IoT Live Patient & Smart Bed Monitoring (`/iot-monitoring`, `/api/iot/*`)**:
  - Real-time MAX30102 (Heart Rate & SpO2), DS18B20 (Temperature), and AD8232 (ECG waveform) telemetry via MQTT (`iot/esp32_mediflow/esp32_mediflow.ino` + `iot/mosquitto/mosquitto.conf`) and Socket.IO (`Chart.js` live charts).
  - Clearly tags telemetry as `esp32_mqtt` vs `simulated` and includes configurable clinician alert thresholds, connectivity watchdog alerts, and staff acknowledge/resolve workflows. Prototype hardware sensors are explicitly marked non-medical-grade.
  - Smart bed occupancy grid synced with `/api/iot/beds/:bedNumber` and hospital dashboards.
- **AI Doctor Copilot & Ambient Consultation (`/doctor/ai-copilot`, `/api/clinical-ai/*`)**:
  - Mandatory informed patient consent before ambient capture/drafting, pause/stop controls, encrypted transcript storage, configurable retention + immediate purge (`/purge-audio`), and explicit physician review/approval before finalizing notes and prescriptions.
  - Hands-free Voice Assistant (`Show next patient`, `Open patient history`, `Show today's appointments`, `Display previous prescriptions`, `Save consultation draft`).
  - AI Patient History Summary with clinician verification, plus AI Lab Report Assistant (`PDF` / `JPEG` / `PNG` magic-byte validated uploads) with reference-range flags and non-diagnostic disclaimers.
  - Optional standalone Python FastAPI microservice in `/ai-service/` (`uvicorn main:app --port 8001`).
- **Guest Patient Flow & QR Check-In (`/guest-booking`, `/qr-check-in`, `/appointment`, `/api/guest/*`)**:
  - Mobile OTP verification, automatic Patient ID generation (`MB-P-...`), smart queue wait-time prediction, scannable QR check-in pass, and self check-in verification.
- **UI & Theme Polish**:
  - Full-width Hero Image Carousel auto-rolling every `2.3s` with hover pause and reduced-motion support.
  - Persistent Light & Dark theme toggle across public and clinical portals.

