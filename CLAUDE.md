# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Status

The NestJS scaffold is in place. Feature modules so far: `fpl` (FPL client, snapshots, sync), `fpl-link` (link and verify an FPL ID: `POST /fpl-link`, `POST /fpl-link/verify`, `GET /fpl-link`), `squad` (`GET /me/squad`), `projections` (player search, compare and transfer simulator; expected points, team rating and captain in `GET /me/briefing`, all calculated by the worker, with explanations from the Anthropic API or templates when `ANTHROPIC_API_KEY` is empty) and `wagers` (credits ledger, `GET /wallet`, weekly top-up, head-to-head wagers, settled by the worker, `GET /leaderboards`) and `social` (private groups), `auth` (sign up, log in, refresh, log out, `GET /me`; protect a route with `@UseGuards(AuthGuard)` and read the user with `@CurrentUser()`). The worker (`src/worker.ts`) runs the FPL sync with BullMQ at startup and every 6 hours, and processes the FPL ID checks the API queues, so the API needs Redis too. It also syncs each verified user's squad, on verification and after every FPL sync, and live player points every 5 minutes while matches are on. `docs/FPL Companion PRD and System Design.md` is the source of truth. Read it before starting a feature.

The PRD calls the repos `fpl-api` and `fpl-mobile`. On disk they are `fm-api` (this repo: the API and the worker) and `../fm-client` (the Expo app).

Every route is rate limited (`src/rate-limit`): 120 a minute by default, tighter with `@RateLimit()` on sensitive ones.

## Commands

Node 24 is pinned in `.nvmrc`. Run `nvm use` first.

- `npm run start:dev`: run the API with auto-reload
- `npm run build`: compile TypeScript into `dist/`
- `npm run lint`: lint with oxlint
- `npm run format`: format with Prettier
- `npm run format:check`: check formatting without changing files (CI runs this)
- `npm test`: unit tests (Vitest, `src/**/*.spec.ts`)
- `npm run test:e2e`: end-to-end tests (`test/*.e2e-spec.ts`)
- Run a single test file: `npx vitest run src/app.controller.spec.ts`
- `docker compose up -d`: start Postgres (localhost:5432) and Redis (localhost:6380). Needs OrbStack running.
- `docker compose ps`: check both services are `healthy`
- `docker compose down`: stop them (data kept). `docker compose down -v` also wipes the database.
- `npm run db:migrate`: after a schema change, create a migration and apply it to the local database
- `npm run db:generate`: then rebuild the typed Prisma client (Prisma 7 doesn't do this as part of `migrate`)
- `npm run db:seed`: load the saved FPL snapshot (`prisma/seed/fpl/`) into the local database. It's safe to run again. `prisma migrate reset` doesn't re-seed in Prisma 7, so run this after a reset.
- `npm run fpl:sync`: pull live data from FPL (`FPL_BASE_URL`) into the local database once, saving the raw responses in `gameweek_snapshots` first. It's safe to run again, and it doesn't need Redis.
- `npm run worker`: build and start the worker. It syncs FPL at startup and then every 6 hours, and keeps running until you press Ctrl+C. Needs Postgres and Redis running.
- `npm run worker:dev`: the same, but it rebuilds and restarts when you change a file
- `npm run db:studio`: browse the local database in your browser
- `npm run openapi`: regenerate `openapi.json` from the code. It doesn't need Postgres, Redis or `.env`. With `npm run start:dev`, Swagger UI is at http://localhost:3000/docs (not in production).
- The app and the e2e tests need Postgres and Redis running (`docker compose up -d`). The app checks the Postgres connection at startup.
- Copy `.env.example` to `.env` before running the app, and set `JWT_SECRET` to your own value (`openssl rand -base64 48`). The app won't start without it, or if it's shorter than 32 characters.

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs on every PR and push to `main`: format check, lint (warnings fail), build, a check that `openapi.json` is up to date, unit tests, `prisma migrate deploy` on an empty Postgres, then e2e tests. `main` is protected: merging needs a PR with a passing `check` job. Run the same commands locally before pushing.

## Working conventions

The project owner is learning backend development through this build.

- Before any change (installing a package, running a command that changes something, or writing a file), explain what it is and why it's needed, then wait for approval. Work in small steps. Approving one step doesn't approve the next.
- Every feature or task gets a ticket first, in `docs/tickets/FM-XXX-short-name.md` (gitignored, local only), written like a Jira ticket from a lead to a mid-level engineer: summary, background, scope, acceptance criteria, technical notes, out of scope, and how to test. `FM-001-repo-cleanup.md` is the reference format. Write the ticket and get it approved before writing code.

## What this is

This is the backend for an FPL (Fantasy Premier League) companion. It produces projections and explained recommendations (captain, transfers, team rating), and runs wagers between users using free credits. In v1 it only reads from FPL and never writes to it.

## Planned stack

- TypeScript and NestJS: one codebase with two entry points, `src/main.ts` (the API) and `src/worker.ts` (scheduled jobs).
- Postgres with Prisma (migrations live in this repo), and Redis with BullMQ for jobs and caching.
- The Anthropic API with structured outputs, validated with Zod.
- Vitest for unit tests, and Testcontainers for Postgres integration tests.
- Docker Compose runs Postgres and Redis locally. A seed script loads a saved FPL snapshot, so local development never calls FPL.
- The API deploys to Railway as Docker images in GHCR. See `docs/deployment.md`.

## Architecture

The app is a modular monolith. Modules live in `src/modules/`: `fpl`, `projections`, `wagers`, `social` and `auth`. Keep the boundaries clean so a module can be split out into its own service later.

- **The API never calls FPL or the AI per request.** The worker fills Postgres and Redis on a schedule, and the API serves only from that data. This is how the app survives the 10x traffic spike in the hour before a deadline. When FPL is down, the API serves the last synced data along with its timestamp.
- **Only the `fpl` module talks to FPL**, because FPL's endpoints are undocumented and can change. Raw responses are stored in `gameweek_snapshots` before they are normalised into tables. The exception is a manager's own data, because `entry/{id}/` contains their real name.
- **`src/projections` holds the expected points model as pure functions with no I/O.** It returns ranges (`low` and `high`), not single numbers, and is versioned with `model_version`.
- **AI explanations are generated by the worker and cached per gameweek.** The model only receives structured inputs, never free recall. Validate every output with Zod and fall back to a template sentence if validation fails.
- **Table ownership:** the worker writes the FPL tables, the API writes the user tables, and only the `wagers` module writes `wagers`, `wager_participants`, `ledger_entries` and `settlements`. The worker also writes `recommendations` (ADR 0004). Another exception (ADR 0003): on `fpl_links`, the worker writes the verification result (`status`, `verified_at`, `failure_reason`).

## Credits and wager invariants

Breaking any of these is a correctness bug:

- `ledger_entries` is append-only. A balance is always `SUM(amount)`. Never add or update a balance column (a cache is allowed).
- Stakes are deducted when a wager is created and when it is accepted, so nothing is ever owed. Unaccepted wagers refund at the deadline. A tie refunds both sides.
- Settlement runs only in the worker and has no public endpoint. It runs only after `gameweeks.data_checked` is true. Each settlement runs in one transaction, and it is idempotent thanks to the unique `settlements.wager_id`. It reads from the stored snapshot.
- Create and accept endpoints require an `Idempotency-Key` header.
- One verified FPL ID per account, and the same ID can never be on both sides of a wager.
- Stake limits: up to 25% of the balance for private wagers and up to 10% for public ones.
- Credits have no cash value: never add any path to buy or cash out credits.
- Never accept or store FPL passwords on the server. FPL ID ownership is verified with a one-time code placed in the FPL team name.

## API contract

NestJS generates `openapi.json`, and it must be committed whenever the API changes. CI checks that it matches the code. Run `npm run openapi` after any API change. Request and response bodies are Zod schemas registered in `apiSchemas` (`src/common/openapi.ts`); point `@ApiBody` and `@ApiResponse` at them with `schemaRef()`. `fm-client` generates its typed client from this file, so an API change that isn't reflected in the spec breaks the client build.

Big decisions get a short ADR in `docs/adr/`.

## Open questions

These aren't decided yet. Don't guess: ask, and record the answer as an ADR in `docs/adr/`.

Answered:

- **Wager lifecycle, scoring and ties.** See `docs/adr/0001-wager-rules.md`.
- **FPL ID verification.** The API queues a job, the worker calls FPL, and the client polls. See `docs/adr/0003-fpl-id-verification.md`.
- **Viewing a team.** Any FPL ID, no proof; only wagers need verification. See `docs/adr/0006-viewing-without-verification.md`.
- **Auth.** Our own JWTs and argon2 password hashing. See `docs/adr/0002-auth.md`.
