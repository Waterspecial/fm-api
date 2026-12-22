# ADR 0005: Credits, wager details and settlement

**Status:** Accepted
**Date:** 2026-12-22

## Decisions
- 1,000 credits on sign-up, recorded the first time they're needed; +100 a week while under 1,000.
- Minimum stake 10. Wagers are only on the next gameweek, before its deadline.
- If a manager had no team that gameweek, both sides are refunded and the wager is `cancelled`. This adds a move from `live` to `cancelled` to ADR 0001.
- Settlement stores FPL's raw picks response per manager and gameweek in `settlement_snapshots`.
- The ledger is append-only in the database (a trigger). Only test cleanup can switch it off, per transaction.
- Spending locks the user row with `FOR NO KEY UPDATE`. Lock order: wager, then user.
- Tests run on the real Postgres from Docker and CI, not Testcontainers.

## Consequences
- Users with credits can't be deleted yet; account deletion needs its own design.
- Wagers unsettled when FPL starts a new season can't be settled automatically.
