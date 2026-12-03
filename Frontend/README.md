# Med-Intel

The React/Vite frontend uses a separate Node.js service and MongoDB. Database credentials and password hashes are never sent to the frontend.

**Prototype only:** Do not use real patient data or make clinical decisions with this application. It has not been clinically validated, security audited, or assessed for Bahrain PDPL, ISO/IEC 27001, or WCAG 2.1 AA compliance.

## Local setup

1. Put `MONGODB_URI` in the `.env` file in the project root (next to `Frontend` and `Backend`). Optionally set `MONGODB_DB_NAME` (defaults to `medintel`) and `PORT` (defaults to `3001`). Keep this file private and never commit it. The OpenAI key is not used by authentication.
2. In `Backend`, run `npm install` and then `npm run dev`. The server connects to MongoDB and creates the required indexes before accepting requests.
3. In `Frontend`, run `npm install` and then `npm run dev`. Open the URL printed by Vite. Its development proxy forwards `/api` requests to `http://localhost:3001`; update `vite.config.js` if you change the backend port.

Signup requires a full name (up to 100 characters), email, phone number, patient or doctor account type, and matching password of at least 8 characters and at most 72 UTF-8 bytes. The signed-in profile menu displays the saved name; existing accounts without one display "Your account" and can add their name in that menu. Email addresses are case-insensitive. Passwords are stored as bcrypt hashes; sessions use an HttpOnly, SameSite=Strict cookie and expire after seven days. Logging out invalidates the current session. Existing accounts without a role are treated as patients.

The public pages use hash URLs such as `#about`, `#features`, and `#contact`, so they can be linked directly without server-side route configuration. The navigation remains visible while scrolling. Signed-in users see only their workspace; logging out returns them to the public site. Contact details and the help, privacy, and terms resources have not yet been published.

## Presentation demo

Demo mode is optional and disabled by default. Use a separate, local development database with synthetic data only. It is not safe for production or a publicly accessible frontend: email ownership is not verified, and anyone with the setup code can claim a demo account.

1. Generate a private random setup code, for example with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep it private.
2. In the root `.env`, set `DEMO_MODE=true`, set `DEMO_SETUP_CODE` to that code, and set `MONGODB_DB_NAME` to a separate database name ending in `_demo` (for example `medintel_demo`). Do not use a database containing real patient data. Restart the backend. Demo mode refuses to start in production or without these settings and binds the backend to localhost; keep the frontend private as well.
3. Sign up the two doctors as Doctor and the two patients as Patient using the specified demo email addresses. For the demo administrator email, select Patient; the valid setup code grants that new account the administrator role. Open **Have a demo setup code?** and enter the private code for each of the five accounts. Accounts may be registered in any order.

Each demo patient gets a labeled synthetic current record, and each doctor is assigned to the corresponding patient once both accounts exist. The patient workspace shows a labeled example report, example doctor-style feedback, and a simulated report overview for records marked as demo data. These are not real reports, doctor-authored feedback, or AI-generated analysis. The demo administrator can manage all accounts, assignments, and records. Signing in to an existing demo account also completes any pending setup, without changing its role or overwriting its record. If an existing account has the wrong role, the workspace shows a warning; a trusted administrator or database operator must resolve it. Setup runs only once per record and assignment, so later edits, deletions, and unassignments are not undone by login. To leave demo mode, stop the backend and remove `DEMO_MODE` and `DEMO_SETUP_CODE` from `.env`; restore the desired database name before restarting.

## Roles and records

Outside demo mode, the application does not create an initial administrator. After registering an account, a trusted database operator can set its role directly in the configured MongoDB database, for example in `mongosh`:

```javascript
db.users.updateOne({ email: "admin@example.com" }, { $set: { role: "admin" } })
```

Replace the example email with the registered account's normalized email and confirm the result matched one account. Log in or reload the page afterwards. Protect database access: anyone able to modify this field can grant administrator privileges.

Administrators can change account roles, create or update custom roles, and assign patients to doctors or custom-role users. A custom role can grant `patients.read` and `patients.write`; write requires read. Custom roles can access only assigned patients, and cannot administer accounts or assignments. Only administrators can assign or unassign patients. Role changes made through the app remove the user's existing assignments; direct database edits bypass this protection and should be restricted to initial administrator setup. Doctor signup is not credential verification; an administrator must verify clinicians before assigning patients.

The administrator workspace also shows each doctor's signup name, email, phone number, and assigned patient accounts. These are account details, not verified professional credentials; missing details on older accounts are shown as unavailable.

Patients can view, but cannot create, edit, or delete, their own single current record. Doctors can manage records for assigned patient accounts; administrators have access to all patient accounts. Records contain a name, age, glucose in mg/dL, blood pressure in mmHg, and BMI. These fields are basic structured inputs, not a medical assessment. Deleting a record does not delete the login account. Record updates overwrite the previous values; report sharing, doctor feedback, historical reports, trends, prediction logs, and graphs are not implemented.

Risk prediction is disabled pending approved and clinically validated models, inputs, and thresholds. OpenAI report analysis is disabled and no patient data is sent to OpenAI. The landing-page chart is illustrative rather than a live dashboard.

## Local datasets

The supplied CSV datasets have been converted to JSON arrays in `Backend/data/heart_disease_uci.json` (920 records) and `Backend/data/diabetes_prediction_dataset.json` (100,000 records). Every CSV column and value is retained as a string, including empty strings for missing values; downstream training or analysis must explicitly validate and convert field types and handle missing values. The files are stored on the backend, not served to the browser or sent to OpenAI.

These are source datasets, not trained models or patient-specific predictions. Their suitability, licensing, provenance and privacy status must be reviewed before use. Developing and evaluating predictive models requires appropriate data handling, independent clinical validation, and approved risk thresholds. The application's current clinical inputs do not cover all dataset fields.

Run `npm test` in `Backend` for the authentication tests, and `npm run lint` and `npm run build` in `Frontend` for frontend checks.

## Deployment

Serve the frontend and `/api` through the same HTTPS origin with TLS 1.2 or higher, routing `/api` to the backend. Set `NODE_ENV=production` on the backend to require secure cookies. The development Vite proxy does not apply to a production build. Configure a persistent MongoDB instance, database network access and a process manager. The built-in authentication rate limiter is per process; use a shared rate-limit store and configure trusted proxies correctly for a multi-instance or reverse-proxy deployment.

This prototype does not establish the requested performance, availability, 1,000-user scalability, accessibility or regulatory targets. It lacks essential production controls including verified identities, password recovery, full audit logging, retention and consent controls, backups, monitoring and security review. Do not deploy it for actual patient information without an appropriate clinical, privacy and security assessment.
