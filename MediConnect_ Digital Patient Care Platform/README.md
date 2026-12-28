# MediConnect: Digital Patient Care Platform

Patient, Doctor and Admin backend built with NestJS, TypeORM and PostgreSQL.

## Local setup

Run commands from this folder, where the NestJS `package.json` is located.

1. Run `npm install`.
2. Create a PostgreSQL database using pgAdmin.
3. Copy `.env.example` to `.env` and enter your database settings and JWT secret.
4. Run `npm run start:dev`.

The API runs at `http://localhost:3000` by default.

## Patient APIs

- `POST /auth/registration`
- `POST /auth/login`
- `PATCH /auth/change-password`
- `GET /patients/:id`
- `PATCH /patients/updatePatientPartially/:id`
- `DELETE /patients/:id`
- `POST /patient-cases`
- `GET /patient-cases?page=1&limit=10`
- `GET /patient-cases/:id`
- `PATCH /patient-cases/:id`
- `DELETE /patient-cases/:id`

Protected APIs require a Bearer Token. A patient can access only their own profile and cases. Only draft cases can be updated or deleted.

Patient-owned entities are PATIENT, PATIENT_CASE and PAYMENT. Local demo payment APIs are available; they simulate outcomes and do not connect to a payment gateway or transfer money. Doctor profile, advice and test-request CRUD, ownership checks and Admin verification are integrated. Coordinator assignment, diagnostic report coordination, follow-ups and reminders are integrated.

## Build

```powershell
npm run build
```

## Folder structure

```text
src/
  main.ts
  app.module.ts
  app.controller.ts
  app.service.ts
  config/
    environment.module.ts
  common/
    guards/
      jwtGuards.ts
      roles.guard.ts
    dtos/
      pagination.dto.ts
  database/
    database.module.ts
  auth/
    dtos/
    auth.controller.ts
    auth.module.ts
    auth.service.ts
    jwtStrategy.strategy.ts
  patient/
    dtos/
    entities/
    patients.controller.ts
    patients.module.ts
    patients.service.ts
    patient-cases.controller.ts
    patient-cases.module.ts
    patient-cases.service.ts
    payments.controller.ts
    payments.module.ts
    payments.service.ts
  doctors/
    dtos/
    entities/
    doctors.controller.ts
    doctors.module.ts
    doctors.service.ts
```

Patient profile, case and payment files are together in `patient`. Authentication stays in `auth`, and shared guards and pagination stay in `common`. Environment loading is in `config`, and the existing TypeORM connection is in `database`.

## Doctor and Admin integration

- Patient login remains `POST /auth/login` with `patientId` and `password`.
- Doctor login is `POST /auth/doctor/login` with `email` and `password`.
- Admin login is `POST /auth/admin/login` with `email` and `password`.
- Patient login returns its JWT in `data`; Doctor and Admin login return it in `data.access_token`.
- Doctor registration is `POST /doctors`. Profile, advice and test-request APIs are under `/doctors` and require the logged-in Doctor's own records.
- Doctors submit profiles through `POST /doctors/profiles/:id/submit`. Admins review them through `PATCH /admins/doctor-profiles/:id/verification`.
- `GET /doctors/verified` lists approved doctors. `GET /auth/me` returns the logged-in account.
- Admin account creation requires an existing Admin token. Create the first one with `npm run admin:create` (see below).
- Swagger UI is available at `http://localhost:3000/api`.

## First Admin, case completion and browser access

- `npm run admin:create` asks for the first Admin's name, email, phone and password. The tables must already exist. It changes nothing if any Admin exists. Without a terminal, set `FIRST_ADMIN_NAME`, `FIRST_ADMIN_EMAIL`, `FIRST_ADMIN_PHONE` and `FIRST_ADMIN_PASSWORD` instead.
- `GET /admins/cases?page=1&limit=10&status=submitted&unassigned=true` lists cases for Admins without medical details. `status` is `draft`, `submitted`, `ADVICE_GIVEN` or `closed`.
- `PATCH /coordinator/cases/:caseId/complete` lets the assigned Coordinator close a case. Advice must be published, every test request declined or its report forwarded, and no follow-up still scheduled. A closed case accepts no new advice, tests or follow-ups.
- `CORS_ORIGINS` in `.env` lists the frontend origins allowed in browsers, separated by commas. If it is empty, browser access from other origins stays blocked. Restart the app after changing it.

## Logging, configuration and advice publishing

Requests log method, path, HTTP status and duration. Query values, headers and bodies are omitted.

Startup validates required database settings, TCP port ranges and a JWT secret of at least 32 non-padding characters. See `.env.example` for variable names; enter local credentials in `.env`.

`POST /doctors/advice/:id/publish` is limited to the assigned Doctor. Publishing changes the advice to `PUBLISHED` and its case to `ADVICE_GIVEN` in one TypeORM transaction. A failed step rolls back both changes. Published advice cannot be edited or deleted, and the Patient can no longer edit that case as a draft.

Database constraint errors use the same error response format as other API errors, without SQL, parameter values or internal driver details.

## Local demo payment

This is a local simulation for the assignment, not a gateway sandbox or a real payment system. No gateway credentials are needed.

- `POST /payments/demo`: Patient JWT required. Body: `{ "paymentId": "PAY001", "caseId": "C-1001", "result": "success" }`. Use `failed` to simulate failure.
- `GET /payments?page=1&limit=10`: list only the logged-in patient's payment attempts.
- `GET /payments/:id`: view only the logged-in patient's payment details.

The fee comes from the selected Doctor's approved profile, never from the request. A successful demo records the full fee as the Doctor's payable amount (no commission), sets `paid_at`, and changes the case from `draft` to `submitted` in the same transaction. Failure is recorded with a zero payable amount, and the case stays `draft`. A failed attempt can be retried with a new payment ID.

Only unpaid draft cases can be paid. Case locking prevents two concurrent successful payments. A failed transaction rolls back the payment and case changes. Draft cases are excluded from Doctor advice/test-request access until payment succeeds.


## Diagnostic Centre

The diagnostic-centre module reuses the existing `DIAGNOSTIC_CENTER`, `TEST_REQUEST`
and `DIAGNOSTIC_REPORT` records. Coordinator imports of the centre/report entities
remain valid through re-exports; no duplicate centre or report table is created.
New tables are `DIAGNOSTIC_TEST` and `DIAGNOSTIC_BOOKING`.

### Database upgrade

Local development retains the existing TypeORM synchronization setting. For an
existing database with synchronization disabled (including `DB_SSL=true`), run:

```powershell
npm run migration:diagnostic
```

This command uses the current environment, adds the two centre columns and two new
tables, and preserves existing records. It does not run automatically at startup.
All existing/new centres initially have pending approval; an Admin must approve
before diagnostic login. Existing diagnostic tokens must be replaced by logging
in again after approval. Do not put real credentials in Postman collections.

### API workflow

1. `POST /diagnostic-center` registers a centre with `centerId`, `centerName`,
   `email`, `phone`, `password` and `location`. The response never includes the hash.
2. Admin lists `GET /admins/diagnostic-centers` and approves/rejects via
   `PATCH /admins/diagnostic-centers/:centerId/verification` with
   `{ "status": "approved" }` or `{ "status": "rejected" }`.
3. Login uses the existing `POST /auth/diagnostic-center/login`. All own-centre
   routes use its bearer token and `diagnostic_center` role.
4. `GET/PATCH /diagnostic-center/me` manages the profile. Password changes use
   `PATCH /diagnostic-center/me/password` with `oldPassword`/`newPassword` and
   invalidate previous sessions.
5. Catalogue: `POST/GET /diagnostic-center/tests`,
   `PATCH /diagnostic-center/tests/:testId`. Tests have name, optional description,
   price and optional isActive. Deactivate instead of deleting referenced tests.
6. Patient/other authenticated roles browse `GET /diagnostic-centers` and
   `GET /diagnostic-centers/:centerId/tests`. Only approved centres and active
   catalogue entries are shown.
7. Existing patient consent, centre selection and Coordinator arrangement remain
   unchanged. The centre lists `GET /diagnostic-center/test-requests` and reads
   `GET /diagnostic-center/test-requests/:requestId` only after arrangement.
8. `POST /diagnostic-center/bookings` accepts `requestId`, `testId`, `scheduledAt`
   (future ISO timestamp). The request must be arranged for this centre and the
   test must be its own active catalogue entry. One booking exists per request.
   List/detail: `GET /diagnostic-center/bookings[/:bookingId]`.
9. `PATCH /diagnostic-center/bookings/:bookingId` reschedules a scheduled booking
   or changes its status to `in_progress`/`cancelled`. A cancelled request can be
   rebooked with POST, reusing that booking record. Completed bookings are locked.
10. `POST /diagnostic-center/test-requests/:requestId/report` reuses report
    submission with `result` and `reportFile`. A report completes any existing
    non-cancelled booking in the same transaction. Legacy arranged requests with
    no booking remain supported. `reportFile` is a reference/path, not a binary
    upload endpoint. The centre lists/reads its reports via
    `GET /diagnostic-center/reports[/:reportId]`.
11. Existing Coordinator review/reject/forward routes remain authoritative.
    Rejected reports can be resubmitted; the same report record is reused.

Own-centre endpoints scope records using the authenticated centre ID. Body fields
cannot change ownership or approval. Approval revocation and password changes
invalidate previous diagnostic tokens. List endpoints accept `page` and `limit`;
new catalogue, booking, report and directory lists return pagination metadata.

### Diagnostic integration tests

```powershell
npm run test:diagnostic
```

On Windows this starts a disposable loopback PostgreSQL 18 cluster on a free port,
runs the built API through real JWT guards, DTO validation and repositories, then
stops/removes only that test cluster. The application's `.env` database is not used.
For another PostgreSQL installation, run the script with `-PostgresBin` pointing
to its bin directory. Tests cover role/ownership boundaries, catalogue, bookings,
concurrent duplicate booking prevention, report review/resubmission/forwarding,
password/approval token revocation and an existing-schema migration.
