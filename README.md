# Time-Off Microservice

A production-grade NestJS microservice for employee time-off management, integrated with an external HCM (Human Capital Management) system. Uses SQLite (better-sqlite3) for local persistence and includes:

- Per-employee mutex locking (no race conditions)
- Idempotency support (`requestKey` field + `Idempotency-Key` header)
- HCM client with retry + circuit breaker
- Stale-cache fallback when HCM is down
- Periodic batch sync with `@nestjs/schedule` cron
- Mock HCM server with failure simulation for tests
- Full unit / integration / e2e test suites

---

## Prerequisites

Install these on your machine before opening the project:

| Tool | Version | Notes |
|------|---------|-------|
| **Node.js** | 20 or 22 LTS | https://nodejs.org/ |
| **npm**     | 10+         | bundled with Node |
| **Python**  | 3.x         | required to compile the `better-sqlite3` native module |
| **C/C++ build tools** | platform-specific | see below |
| **Git**     | latest      | optional, for source control |

Build tool requirements for `better-sqlite3`:
- **macOS**: `xcode-select --install`
- **Windows**: `npm install --global windows-build-tools` (run in an admin PowerShell), or install the "Desktop development with C++" workload in Visual Studio Build Tools
- **Linux**: `sudo apt-get install -y build-essential python3`

---

## Open in VS Code

1. Unzip the project folder somewhere convenient (e.g. `~/projects/time-off-service`).
2. Launch VS Code and open that folder: **File → Open Folder…**
3. (Recommended) Install these VS Code extensions when prompted:
   - **ESLint** (`dbaeumer.vscode-eslint`)
   - **Prettier - Code formatter** (`esbenp.prettier-vscode`)
   - **Jest** (`Orta.vscode-jest`) — runs tests inline with green/red gutters
   - **NestJS Files** (`ashinzekene.nestjs`) — optional, scaffolding helpers
4. Open the integrated terminal: **View → Terminal** (or `` Ctrl+` `` / `` Cmd+` ``).

---

## Install dependencies

In the VS Code terminal, from the project root:

```bash
npm install
```

This compiles `better-sqlite3` against your local Node version. If install fails, ensure Python and the C/C++ build tools above are present, then run `npm rebuild better-sqlite3`.

---

## Run the service

### Development (auto-reload)

```bash
npm run dev
```

The HTTP server starts on **http://localhost:3000** by default.

### Production-style

```bash
npm run build
npm start
```

The SQLite database file is created at `./time-off.sqlite` on first run (override with the `DB_PATH` env var).

### Point at an HCM endpoint

By default the service expects the HCM API at `http://localhost:4000`. Override with:

```bash
HCM_BASE_URL=http://your-hcm-host:port npm run dev
```

For local development without a real HCM, run the included mock:

```bash
npm run mock-hcm
```

This starts the mock HCM on `http://localhost:4000`.

---

## API endpoints

| Method | Path | Body / Params | Notes |
|--------|------|---------------|-------|
| POST   | `/time-off/request` | `{ employeeId, startDate, endDate, days, reason?, requestKey? }` | Creates a PENDING request. Send same `requestKey` to dedupe. |
| POST   | `/time-off/approve` | `{ requestId, approverId }` | Calls HCM to deduct balance, marks APPROVED. |
| POST   | `/time-off/reject`  | `{ requestId, approverId, reason? }` | Marks REJECTED, no HCM deduction. |
| GET    | `/balances/:employeeId` | — | Returns balance from cache or HCM (with stale-cache fallback). |
| POST   | `/sync/batch`       | `{ employeeIds: string[] }` | Manually trigger batch sync of balances from HCM. |

All write endpoints support an `Idempotency-Key` HTTP header — replaying a request with the same key returns the cached response.

---

## Run the tests

```bash
npm run test           # unit + integration (25 tests)
npm run test:unit      # 16 unit tests
npm run test:integration  # 9 integration tests (uses mock HCM in-process)
npm run test:e2e       # 5 end-to-end tests (full lifecycle)
npm run test:cov       # with coverage report
```

### VS Code: run/debug tests interactively

With the **Jest** extension installed, every `it()` block in `test/**/*.spec.ts` shows a ▶/▼ icon — click to run or debug a single test with breakpoints. The **Run and Debug** sidebar (Ctrl/Cmd+Shift+D) also offers a generated "Jest Current File" launch profile.

---

## Project layout

```
src/
  app.module.ts             # root NestJS module
  main.ts                   # bootstrap (port 3000)
  common/                   # locks, idempotency, exception filter
  hcm/                      # HCM client (retry + circuit breaker)
  balances/                 # balance cache + read API
  time-off/                 # request / approve / reject
  sync/                     # batch sync + cron schedule
  config/                   # env-driven configuration
test/
  unit/                     # service-level unit tests
  integration/              # API-flow + HCM-failure tests
  e2e/                      # full lifecycle
  mock-hcm/                 # standalone mock HCM Express server
  utils/                    # shared test bootstrap
```

---

## Environment variables

| Var | Default | Purpose |
|-----|---------|---------|
| `PORT`               | `3000`               | HTTP port |
| `DB_PATH`            | `time-off.sqlite`    | SQLite file path |
| `HCM_BASE_URL`       | `http://localhost:4000` | Upstream HCM URL |
| `HCM_TIMEOUT_MS`     | `5000`               | Per-request HCM timeout |
| `HCM_MAX_RETRIES`    | `2`                  | Retries on 5xx / network error |
| `HCM_CACHE_TTL_MS`   | `60000`              | Balance-cache freshness window |
| `HCM_FAIL_THRESHOLD` | `5`                  | Circuit-breaker open threshold |
| `HCM_COOLDOWN_MS`    | `15000`              | Circuit-breaker cooldown |
| `SYNC_CRON`          | `0 */15 * * * *`     | Periodic batch-sync cron |

---

## Troubleshooting

- **`Error: Cannot find module 'better-sqlite3'`** — `npm rebuild better-sqlite3` after ensuring Python + C++ build tools are installed.
- **Port 3000 already in use** — `PORT=3001 npm run dev`.
- **Tests leave behind `.test-db-*.sqlite`** — safe to delete; created/torn down per test, but a hard kill can leak files.
