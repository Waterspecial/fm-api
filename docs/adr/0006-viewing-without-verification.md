# ADR 0006: Viewing a team needs no proof of ownership

**Status:** Accepted
**Date:** 2026-12-23

## Context
Linking meant putting a code in the FPL team name. In first use it was too much work just to see a team, and everything it unlocked is public on FPL.

## Decision
- A user enters any FPL ID and sees that team's squad, rating, captain and transfers.
- Wagers still need a verified ID (unchanged). The app hides wagers for now.
- The API queues a squad sync when an ID is chosen. The worker sets `entry_not_found` if FPL has no such team.
- Changing team deletes the user's saved recommendations. This is an exception to ADR 0004: the API deletes rows the worker wrote.

## Consequences
- Several accounts can view the same team, including one verified by someone else.
- Anyone signed in can make the worker fetch a team, limited to 30 an hour per user.
- Before wagers return to the app, it needs the verification screen again.
