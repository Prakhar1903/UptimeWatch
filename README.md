# UptimeWatch

UptimeWatch monitors service URLs and records outages and recoveries. The local app has three processes: the Express API and checker, the React dashboard, and an independent Express demo target.

**[Watch the UptimeWatch demo (3:17)](https://drive.google.com/file/d/1FgdQ5u1eMtGWYmHnsl5W_sj5_MKpMmWt/view?usp=sharing)** — Follow a live outage from the first failed check through recovery and incident resolution.

## Features

- Sign up, sign in and manage a private list of URLs. Each owner can edit, pause, resume or delete a service.
- Check HTTP and HTTPS endpoints every 30–60 seconds, or every 10 seconds in demo mode.
- Inspect response times, recent checks and outage duration on a dashboard that refreshes automatically.
- Add investigation notes and record the root cause and fix after recovery.

## What happens when an API fails?

A developer registers a URL, watches the response-time chart and investigates failures in a service-specific timeline. The third consecutive failure opens one incident. The first successful check ends the downtime. The owner can then document the cause and fix before marking the incident resolved.

| Investigating an HTTP 503 outage | Resolved after HTTP 200 |
| --- | --- |
| ![Incident and failed checks](docs/screenshots/incident.png) | ![Saved root cause and resolution](docs/screenshots/resolved.png) |

## Architecture and technology stack

The React and Vite dashboard calls an Express API. Node.js runs a scheduled checker in the same process. Mongoose writes the results to a MongoDB replica set.

```mermaid
flowchart LR
  UI[React dashboard] -->|JWT| API[Express API]
  API --> DB[(MongoDB)]
  Checker[Node checker] -->|GET| Target[Monitored URL]
  Checker -->|Transactional write| DB
  DB -->|Due services| Checker
```

[Walk through the source files and demo](docs/WALKTHROUGH.md)

## Requirements and install

Use Node.js 22.12 or newer, npm, MongoDB with replica-set support, and `mongosh`. Run these commands from the project root.

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm ci --prefix demo-target
cp -n backend/.env.example backend/.env
```

## Choose a database

The backend reads `MONGODB_URI` from `backend/.env`. For Atlas, use the Drivers connection string with `/uptimewatch` before the query string, allow the backend IP, and grant read and write access to that database. Skip local setup when using Atlas. Use a separate development replica set for integration tests.

## Local MongoDB replica set

Use port 27018 and a project-local, Git-ignored data directory so you do not have to stop or reconfigure another MongoDB instance. In a separate terminal, run:

```sh
mkdir -p .uptimewatch-mongo
mongod --dbpath .uptimewatch-mongo --port 27018 --bind_ip 127.0.0.1 --replSet uptimewatchRs
```

Initialize this data directory once from another terminal:

```sh
mongosh 'mongodb://127.0.0.1:27018/admin?directConnection=true' --quiet \
  --eval 'rs.initiate({_id:"uptimewatchRs",members:[{_id:0,host:"127.0.0.1:27018"}]})'
mongosh 'mongodb://127.0.0.1:27018/admin?directConnection=true' --quiet \
  --eval 'db.hello().isWritablePrimary'
```

Wait for the second command to print `true`. On later runs, start the same `mongod` with the same data directory and skip `rs.initiate`.

## Start and demo

Run each component in a separate terminal from the project root. This backend command generates a secret for the demo session without printing it or modifying your local `.env`. Store your own generated secret in ignored `backend/.env` if you want sessions to survive backend restarts.

```sh
JWT_SECRET="$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')" \
NODE_ENV=development DEMO_MODE=true ALLOW_LOCAL_DEMO=true \
DEMO_TARGET_URL='http://127.0.0.1:4001/health' npm --prefix backend run dev
```

```sh
npm --prefix frontend run dev -- --host 127.0.0.1
```

```sh
npm --prefix demo-target start
```

1. Run `curl -i http://127.0.0.1:5173/api/health`. Expect HTTP `200` with `"ok":true` and `"database":"connected"` once the replica set and indexes are ready. When the database is unavailable, expect HTTP `503` and `"ok":false`.
2. Open http://127.0.0.1:5173 and create an account. Add a service named **Demo target** with exactly `http://127.0.0.1:4001/health`. An Up status and a check timestamp should appear. Demo mode uses 10-second checks regardless of the normal interval shown in the form.
3. Press **Ctrl+C** in the demo-target terminal only. The first and second failures increase the streak and retain Up. The third marks it Down and opens an outage dating from the first failure. Let one more check fail and verify that there is still one open outage.
4. Before the next scheduled check, run `npm --prefix demo-target start` in the same terminal. The first successful check marks the service Up, closes the outage, and calculates the duration from the first failed check. Expect about 40 seconds if the first recovery check comes one tick after the fourth failure. The automated acceptance case uses exact timestamps and expects precisely 40 seconds.
5. Sign out and create a second account. Its service list starts empty. The integration tests also check direct requests using another user's service ID.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT` | Express port, default `5000`. |
| `MONGODB_URI` | Required MongoDB replica-set URI. The local example uses database `uptimewatch` on port 27018. |
| `JWT_SECRET` | Required generated secret of at least 32 bytes. Keep it out of Git. |
| `JWT_EXPIRES_IN` | JWT lifetime, default `1d`, maximum `30d`. Accepts seconds, minutes, hours, or days. |
| `NODE_ENV` | `development`, `test`, or `production`. Use `production` on deployed instances. |
| `DEMO_MODE` | Uses a 10-second check interval when `true`. Otherwise each service uses 30–60 seconds. |
| `ALLOW_LOCAL_DEMO` | Enables the exact loopback exception only in development when `true`. |
| `DEMO_TARGET_URL` | Canonical loopback URL to allow when the exception is enabled. |
| `API_PROXY_TARGET` | Vite shell variable. Defaults to `http://127.0.0.1:5000`. |
| `MONGODB_TEST_URI` | Replica-set URI for backend integration tests. The runner creates and drops a uniquely named `uptimewatch_test_*` database. |

## Tests and frontend build

```sh
npm --prefix backend run test:unit
MONGODB_TEST_URI='mongodb://127.0.0.1:27018/admin?replicaSet=uptimewatchRs' npm --prefix backend run test:integration
npm --prefix frontend run build
```

`npm --prefix backend test` runs both suites. If `MONGODB_TEST_URI` is unset, the replica-set suite reports a skip. The test database is separate from the demo database. Use a development replica set for tests. The allocated test database is deleted when the suite exits normally.

## How I used Code0

I used the Code0 extension in VS Code while building UptimeWatch. One issue I ran into early on was that the frontend loaded fine, but I couldn't create an account. That ended up being a useful way to understand how the different parts of the app connect.

### 1. Setting up the project

I asked Code0 to set up React, Express and MongoDB. It also added a [health endpoint](backend/src/controllers/health.controller.js) and configured Vite to forward requests starting with `/api` to Express. We checked `/api/health` directly on the backend and through Vite. Both returned HTTP 200 and showed MongoDB as connected.

### 2. Keeping each user's services private

Code0 helped me add signup, login and JWT authentication. The part I wanted to check was what would happen if someone knew another user's service ID. The [integration tests](backend/test/replica.integration.test.js) used two accounts and tried to read, edit and delete the first account's service from the second. Those requests returned 404. A request without a token returned 401.

### 3. Deciding when a service is down

I wanted to avoid reporting an outage every time a single request failed. Code0 helped implement the [three-failure rule](backend/src/services/outage-state.js). During one local demo, the first check failed at 10:12:50 PM. The dashboard marked the service Down at 10:13:12 PM, and it recovered at 10:13:23 PM. The recorded downtime was **33 seconds** because we counted from the first failed check. Counting from the third would have missed 22 seconds.

### 4. Testing the recovery time

Code0 helped write a [test with fixed timestamps](backend/test/monitoring.test.js). Checks fail at 0, 10, 20 and 30 seconds, then succeed at 40 seconds. That gives us an exact result to check even when the timing of a live demo varies. Code0's first run passed six tests but skipped the database suite. A later run against a local MongoDB replica set passed all 12 tests with zero skips.

### 5. Fixing the signup issue

I shared the Vite proxy error with Code0. At first, Vite couldn't reach Express. After the backend started, signup showed “Database is temporarily unavailable.” That change helped narrow down the problem. Express was receiving the request, but MongoDB wasn't ready. Once the local replica set was running, `db.hello().isWritablePrimary` returned `true` and signup worked in the browser.

The [development log](CODE0_LOG.md) has the file changes and steps to repeat these checks.

## Interview walkthrough

- The scheduler selects due, unpaused services and keeps one in-flight check per service. It starts the clock before DNS, rejects a hostname if any returned address is private or special-use, and connects to a validated address while preserving the HTTP Host header and TLS certificate hostname. The check stops at response headers. A 2xx or 3xx succeeds and redirects are left unfollowed.
- The checker records when the check started. The first failure saves that timestamp, the second increases the streak, and the third confirms downtime. The outage starts at the first failure because that is the earliest failure the app observed. A successful check resets the streak and, when an outage is open, closes it using its own start timestamp.
- A transaction fences the check by service ID, pause state, and monitoring version. The check result, new service state, and outage change commit as a unit. A unique partial index prevents a second open outage for the service. MongoDB holds the streak and open outage across process restarts. The dashboard polls bounded history so the browser can show the result without reloading forms.

## Limitations

- Run one backend/checker process. It starts at most 20 checks at a time and polls for due work every second. Under load or during a database interruption, checks can start late. An outage duration measures observed downtime and may differ from the actual downtime.
- Check history expires after seven days via MongoDB TTL cleanup. The dashboard shows up to 60 checks and 50 outages per service. Outage history has no TTL.
- The local exception is limited to the configured loopback URL in development. The demo service listens on the same machine as the checker.

## Deploy a single checker instance

1. Install the locked backend dependencies with `npm ci --omit=dev --prefix backend`. Supply a production MongoDB replica-set URI for the application's database, a stable generated `JWT_SECRET`, `JWT_EXPIRES_IN=1d`, `NODE_ENV=production`, `DEMO_MODE=false`, and `ALLOW_LOCAL_DEMO=false` using the process supervisor's environment or secret store. The database user needs read and write access and permission to create the application's indexes.
2. Run `npm --prefix backend start` under a supervisor with one process. Give the deployment a health probe at `GET /api/health` and wait for HTTP 200 after MongoDB and indexes are ready. Restrict direct backend access to the reverse proxy or private network. Stop the old checker before starting its replacement. A second process would independently schedule checks.
3. Build the frontend with `npm ci --prefix frontend` and `npm --prefix frontend run build`. Serve `frontend/dist/` over HTTPS and route `/api/` to Express on the same origin. Preserve the `/api` prefix. For example, a reverse proxy on the same machine can use the following Nginx locations inside its HTTPS server block. Use the actual absolute path to the built frontend.

```nginx
root /srv/uptimewatch/frontend/dist;
location /api/ {
    proxy_pass http://127.0.0.1:5000;
}
location / {
    try_files $uri $uri/ /index.html;
}
```

4. Confirm that the public site's `/api/health` returns HTTP 200, then sign in and register a public test URL you control. The development demo remains local. Restrict application egress to public destinations as an additional deployment control. If exposing registration publicly, configure rate limits for signup and login at the proxy.

## Automatic incidents

The third consecutive failed check opens an outage and its incident together. In the monitored service's **Incidents** panel, expand the incident and add an investigation note. Restart the target and wait for **Recovery detected**, then enter the optional **Root cause** and **Resolution summary** and select **Mark resolved**. The outage duration ends when recovery is detected, while the incident stays open for review. A URL replacement records a target change and also allows the old incident to be closed. Existing outages from before this feature have no incident attached.
