# Explain UptimeWatch by following one service

Start with the question a developer asks during an outage. When did my API stop responding, and what fixed it? Show one URL, stop its server, and follow the code below while the checks run.

## 1. Sign in and add a service

- **frontend/src/main.jsx** chooses the sign-in form or dashboard based on the token in session storage. Signing out clears that token. **AuthForm.jsx** submits the email and password through **api.js**, which sends JSON, attaches the bearer token to authenticated requests, and turns failed responses into errors.
- **backend/src/app.js** connects Express middleware and routes. **server.js** starts the HTTP listener, waits for database setup, then starts the checker. Importing the app alone lets Supertest exercise routes without launching a second scheduler.
- **config/env.js** validates settings. **config/db.js** checks for a replica set and creates indexes. **routes/health.routes.js** and **controllers/health.controller.js** expose database readiness through the health endpoint.
- **routes/auth.routes.js** maps signup, login and profile requests to **controllers/auth.controller.js**. Signup stores a bcrypt hash in **models/user.js**. Login compares the password with the hash and signs an expiring token containing the user ID.
- **middleware/auth.js** verifies the JWT signature and expiry before assigning req.userId. **routes/services.routes.js** runs this middleware before service and incident handlers. **controllers/services.controller.js** includes the owner in database queries. Knowing someone else's service ID gives you no access. **middleware/errors.js** formats request errors.
- **frontend/src/ServiceForm.jsx** sends only changed fields when editing. A rename preserves the health streak. A URL change resets the current health and closes any old outage as a target change.

**Try it.** Open a second account. Its service list should be empty. Explain why hiding a button in React alone would leave the API unprotected.

## 2. Take the target offline

Stop only **demo-target/server.js**. Keep the backend running.

- **backend/src/services/checker.js** polls for due work every second. Each service has a next-check time. An in-memory set tracks running IDs and releases each ID in a finally block. The set belongs to one process, which is why the deployment uses one checker.
- **target.js** checks the protocol and all DNS answers. This protects against server-side request forgery, where a submitted URL could make the backend contact a private service. The exact development demo URL is an exception.
- **request-check.js** connects to a validated address while keeping the hostname for HTTPS verification. One five-second deadline covers DNS and response headers. A redirect counts as success without requesting its destination. The probe measures time to headers and cannot establish whether the full page works.
- **outage-state.js** computes the next state without writing to MongoDB. The first failure stores its time. The second increases the count. The third confirms Down and uses the first timestamp as the outage start. A success resets the streak.

**Predict the result.** Checks fail at seconds 0, 10, 20 and 30. The outage opens at 20 with a start of 0. Recovery at 40 gives 40 seconds of observed downtime. Real scheduling can drift.

## 3. Follow the database write

- **models/monitoring.js** defines Service (current state), CheckResult (one measurement), Outage (a downtime interval), and Incident (the investigation). The seven-day TTL applies only to measurements. A partial unique index allows one open outage per service while keeping closed ones. A unique outage reference allows one incident per outage.
- **services/save-check.js** commits related writes together. A transaction prevents a crash between saving Down and creating the incident from leaving half the change visible. It checks the service version and pause state in the write. If a user pauses and resumes while a request runs, its old version no longer matches.

**Explain the difference.** The in-memory set prevents concurrent probes within the process. The version check rejects stale results. The indexes enforce uniqueness in storage.

## 4. Restore the target and finish the investigation

- **frontend/src/Dashboard.jsx** polls the selected service's data every three seconds. This refresh interval is independent of the ten-second demo probe interval. Closing the browser leaves the Node checker running.
- **ServiceDetails.jsx** draws the chart, calculates the fraction of recent checks that passed, and ticks the outage timer every second. The success percentage counts samples. It cannot measure unobserved time between checks.
- **Incidents.jsx** renders the timeline and holds unsaved notes locally. **backend/src/controllers/incidents.controller.js** filters writes by owner, service, incident and unresolved state. After recovery or target replacement, it can store optional root cause and resolution summary with the resolution timestamp. A replacement is labeled separately because the original target's recovery was never observed.

**Try it.** Add a note, restart the demo target and wait for recovery. Record why the service failed and what restored it. Resolve, reload and expand the incident. Explain why taking five minutes to write the summary does not add five minutes to the outage.

## 5. Show the evidence

**backend/test/monitoring.test.js** checks timing, address validation, redirects, overlap prevention and failure transitions. **backend/test/replica.integration.test.js** exercises Express and a dedicated MongoDB database, including ownership, retries, restart recovery, notes and resolution. Use the commands in the README. Check the skipped count before reporting a pass.
