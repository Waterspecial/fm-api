# ADR 0003: FPL ID verification runs in the worker; the app polls

**Status:** Accepted
**Date:** 2026-12-22

## Context
FR-02: a user links an FPL manager ID and proves they own it by putting a one-time code in their FPL team name. The app then checks the team name through FPL's public `entry/{id}/` endpoint.

That check needs a call to FPL at the moment the user asks for it. But two rules in `CLAUDE.md` forbid the API from making it:
- **The API never calls FPL per request.** Otherwise the API slows down or fails whenever FPL does, which is worst in the hour before a deadline.
- **Only the `fpl` module talks to FPL**, and it runs in the worker.

## Decision
The API queues a job, the worker calls FPL, and the app polls for the result.

1. `POST /fpl-link` with `{ fplEntryId }`: the API saves a **pending** link with a new one-time code and returns the code. No FPL call.
2. The user adds the code to their FPL team name, then taps "I've updated my team name".
3. `POST /fpl-link/verify`: the API marks the link **checking**, adds a `verify-link` job to a BullMQ queue, and returns **202 Accepted**. No FPL call.
4. The worker takes the job, fetches `entry/{id}/` through `FplClient`, and checks whether the team name contains the code. It saves the result on the link: **verified** or **failed** (with a reason).
5. The app polls `GET /fpl-link` every couple of seconds until the status is no longer `checking`.

## Why
- **It keeps the two rules.** FPL being slow or down affects one background job, not the API.
- **Retries come for free.** BullMQ retries the job with a backoff when FPL fails, and the user never sees a hung request.
- **One job per link at a time.** The job id is the link id plus the code, so tapping "verify" five times queues one job, not five.
- **Polling is simple** for a check that takes a few seconds and happens once per user. WebSockets or push would be overkill.

## Consequences
- **The API now needs Redis**, to add jobs to the queue. If Redis is down, `verify` returns 503. Until now only the worker used it. The API only adds jobs; it never processes them.
- **A table-ownership exception.** `fpl_links` is a user table, which the API writes. The worker may write **only the verification result** on it (`status`, `verified_at`, `failure_reason`). The API owns everything else: creating the link, the code, the `checking` status and `checked_at`. Recorded in `CLAUDE.md`.
- **Verification isn't instant.** It takes a job pickup plus one FPL call, usually a few seconds. FPL's CDN may also serve a team name that is a minute or two old, so the app should say "this can take a minute" and let the user retry.
- **If the worker is down, links stay `checking`.** The API shows the time the check was queued, so the app can say "still checking" rather than spin forever. A stuck check can be retried after 2 minutes.
- **The queue name and job name are shared** by the API (producer) and the worker (consumer), so they live in shared code, not in `src/worker/`.
