# Code0 Development Log

## Task 1: Project Setup & Health Endpoint

### What I asked
Scaffold the UptimeWatch project, add `.env.example`, connect Express to MongoDB, and expose `GET /api/health` without adding unapproved dependencies.

### What you did
- Created `backend/package.json` with `express`, `mongoose`, and `dotenv` (omitting `cors` since Vite's `/api` proxy will be used locally).
- Added `backend/.env.example` and `backend/.env` with MongoDB, port, JWT, and demo mode placeholders.
- Implemented `env.js`, `db.js`, `health.routes.js`, `app.js`, and `server.js` to connect to MongoDB and expose `GET /api/health`.

### Files changed
- `backend/package.json`
- `backend/.env.example`
- `backend/.env`
- `backend/src/config/env.js`
- `backend/src/config/db.js`
- `backend/src/routes/health.routes.js`
- `backend/src/app.js`
- `backend/src/server.js`
- `CODE0_LOG.md`

### How to check it
1. Start the backend from `backend/`: `npm run dev`
2. Request `GET http://localhost:5000/api/health` (e.g., `curl http://localhost:5000/api/health`) and verify `{ "ok": true, "database": "connected" }`.

### What I verified or corrected

We called /api/health directly on port 5000 and through Vite on port 5193 for the demo.

### Final outcome

Both returned HTTP 200 and reported a connected database.


## Stage 1 completion

### What I asked

Finish the Stage 1 setup and verify `GET /api/health` through the Vite proxy where the local environment permits.

### What you did

- Validated the backend port and MongoDB connection string without printing credentials.
- Started Express independently of MongoDB so the health endpoint can return HTTP 503 while the database is unavailable.
- Added the React entry point and Vite proxy, locked the frontend dependencies, and documented local setup.

### Files changed

- `.gitignore`, `README.md`, and `CODE0_LOG.md`
- `backend/.env.example`, `backend/src/server.js`, `backend/src/config/env.js`, and `backend/src/config/db.js`
- `backend/src/controllers/health.controller.js` and `backend/src/routes/health.routes.js`
- `frontend/package.json`, `frontend/package-lock.json`, `frontend/index.html`, `frontend/src/main.jsx`, and `frontend/vite.config.js`
- `demo-target/.gitkeep`

### How to check it

1. Follow the local MongoDB and dependency setup in `README.md`.
2. Run `npm --prefix backend run dev` and `npm --prefix frontend run dev` in separate terminals.
3. Run `curl -i http://127.0.0.1:5173/api/health`. Expect HTTP 200 and `"database":"connected"` while MongoDB responds, or HTTP 503 and `"database":"disconnected"` when it is unavailable.
4. Run `npm --prefix frontend run build` to build the React app.

### What I verified or corrected

I shared the proxy error and then the signup error with Code0. Once Express was reachable, the 503 pointed to the database. We checked the local replica set with db.hello().isWritablePrimary.

### Final outcome

MongoDB reported true and the browser signup succeeded.


## Stage 2 · Authentication

### What I asked

Implement signup, login, and the current-user endpoint.

### What you did

Added email normalization, bcrypt password storage, expiring JWTs, centralized errors, and startup creation of the unique email index.

### Files changed

Backend auth routes, controller, middleware, User model, startup, configuration, and package manifests.

### How to check it

Set JWT_SECRET in backend/.env. Call POST /api/auth/signup, POST /api/auth/login, and GET /api/auth/me using the returned bearer token.

### What I verified or corrected

The two-account test tried to read and change a service using the other account’s token. We also requested the service list without a token.

### Final outcome

Cross-account requests returned 404. The unauthenticated request returned 401.


## Stage 3 · Service management

### What I asked

Add private service management and bounded history endpoints.

### What you did

Added owner-filtered CRUD, pause/resume, bounded history, MongoDB models, and URL validation with public-address checks.

### Files changed

Backend service, route, controller, model, configuration, and app files.

### How to check it

Sign in as two users, create a service with one account, and request that service with the other account. Expect HTTP 404.

## Stage 4 · Checker and demo target

### What I asked

Run scheduled checks and provide an independent stop/restart target.

### What you did

Added a scheduler with per-service overlap protection, a five-second DNS-to-headers deadline, address pinning, and the loopback Express demo target.

### Files changed

Backend checker, request and persistence modules, configuration, startup, and demo-target package and server.

### How to check it

Start the demo target and register http://127.0.0.1:4001/health with development demo mode enabled.

### What I verified or corrected

We stopped only the demo target and watched the dashboard refresh. It stayed Up through the first two failed checks.

### Final outcome

The third failure changed the service to Down. The checker kept running while the target was offline.


## Stage 5 · Outages and recovery

### What I asked

Implement durable outage transitions, recovery, and stale-result protection.

### What you did

Commit the check, health state, and outage together in MongoDB. Fence each check by the active monitoring version, keep one open outage per service, and preserve streaks after restart.

### Files changed

Backend outage state, check persistence, database startup, and server files.

### How to check it

Run the controlled-timestamp acceptance test and the replica-set integration tests.

### What I verified or corrected

The first failure was at 10:12:50 PM, confirmation at 10:13:12 PM and recovery at 10:13:23 PM.

### Final outcome

The outage lasted 33 seconds. The start time matched the first failed check.


## Stage 6 · Dashboard

### What I asked

Add account forms, service controls, and a responsive monitoring dashboard.

### What you did

Added sign-in and sign-up, service forms and actions, non-disruptive polling, latest check details, a response-time chart, and outage history.

### Files changed

Frontend entry point, API helper, authentication, dashboard, service components, and styles.

### How to check it

Run npm --prefix frontend run build, start the stack, and check the dashboard at http://127.0.0.1:5173.

## Stage 7 · Tests and walkthrough

### What I asked

Verify the monitoring workflow and document the demo.

### What you did

Added controlled network and timeline tests and dedicated replica-set API and persistence tests. Documented prerequisites, the three-process demo, the acceptance timeline, and the interview walkthrough.

### Files changed

README.md, backend test suites, test commands, readiness checks, and the local MongoDB ignore rule.

### How to check it

Run the test and demo commands in README.md. Supply MONGODB_TEST_URI to exercise the database-backed suite.

### What I verified or corrected

Code0’s first run skipped the database suite. We later ran both suites with MONGODB_TEST_URI set and checked the skipped count.

### Final outcome

All 12 tests passed with zero skips, including the controlled 40-second recovery case.


## Stage 8 · Deployment instructions

### What I asked

Explain how to deploy the dashboard, one backend/checker, and MongoDB.

### What you did

Documented the production environment, replica-set permissions, single-process rollout, same-origin proxying, and post-start checks.

### Files changed

README.md and CODE0_LOG.md.

### How to check it

Follow the README deployment section when you are ready to deploy. No deployment was run.

## Dashboard review and corrections

The following entries cover later work with Codex. The five Code0 examples are summarized in the [README](README.md#how-i-used-code0).

### What I asked

Review the existing UptimeWatch project and fix issues that affect the monitoring demo.

### What you did

Aligned HTTP result displays with the stored httpStatus field, showed the effective demo interval, clarified the sampled success rate, scoped the selected service to the filtered list, and allowed slow dashboard requests to finish between polling ticks.

### Files changed

backend/src/services/checker.js, backend/src/controllers/services.controller.js, frontend/src/Dashboard.jsx, frontend/src/ServiceDetails.jsx, and CODE0_LOG.md.

### How to check it

Run the backend suite against a dedicated replica set and build the frontend using the README commands. In demo mode, inspect a redirect result and the 10-second interval. Filter a selected service out of the list and then enter a filter with no matches. The details should follow the visible list. Slow the service-list response beyond three seconds and confirm it still loads.

## Service status dashboard polish

### What I asked

Polish the status header and add a check strip, failure count, and live outage duration.

### What you did

Grouped health, cadence and latest check time in the header. Added a three-failure indicator, an interactive strip for the latest 24 checks, and an elapsed timer for the open outage.

### Files changed

frontend/src/ServiceDetails.jsx, frontend/src/styles.css, and CODE0_LOG.md.

### How to check it

Run the demo in the README. Stop the target and inspect the failure indicator and check strip. After the third failure, watch the timer advance. Restart the target and check that recovery removes the timer. The frontend build passed. Chrome checks with controlled API responses covered keyboard inspection, the mobile layout, timer updates, and recovery.

## Automatic incidents

### What I asked

Open incidents automatically on the third failure, support investigation notes, and allow resolution after recovery.

### What you did

Added a transactionally linked incident, owner-scoped incident actions, and a timeline in the service panel. Expanded the replica-set integration scenario to exercise the incident lifecycle.

### Files changed

Backend monitoring model, checker persistence, database setup, service and incident controllers, routes, and integration tests. Frontend dashboard, service details, incident panel, and stylesheet. README.md and CODE0_LOG.md.

### How to check it

Run the README demo. At the third failed check, add a note to the open incident. Restart the target, then mark the incident resolved after recovery appears.

## Single-service dashboard redesign

### What I asked

Make the UI feel complete with one service.

### What you did

Replaced the persistent sidebar with a multi-service picker, grouped the response chart and check strip, and placed the success breakdown beside the incident panel.

### Files changed

frontend/src/main.jsx, Dashboard.jsx, ServiceDetails.jsx, Incidents.jsx, styles.css and CODE0_LOG.md.

### How to check it

Open one monitored service and inspect the chart, check history, and incident timeline. The production build passed. Chrome previews used a snapshot of local demo checks at 1320px and 390px with a sample account label.

## Codex follow-up — resolution details and learning walkthrough

### What I asked

Add root cause and resolution summaries and help me explain the project.

### What you did

Codex added optional resolution fields, API validation, owner and persistence checks, a React form, and a file-by-file guide. This entry documents Codex work separately from Code0 activities.

### Files changed

backend/src/models/monitoring.js, backend/src/controllers/incidents.controller.js, backend/test/replica.integration.test.js, frontend/src/Incidents.jsx, README.md, docs/WALKTHROUGH.md, docs/screenshots/ and CODE0_LOG.md.

### How to check it

After a recovery, record the cause and fix, mark the incident resolved, reload and reopen it. Confirm both fields remain and that the recorded outage duration is unchanged.
