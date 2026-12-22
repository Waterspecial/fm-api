# ADR 0004: The worker writes recommendations

**Status:** Accepted
**Date:** 2026-12-22

## Context
The PRD lists `recommendations` as user data, which the API writes. But they're calculated on a schedule, and the API never calculates or calls the AI per request.

## Decision
The worker owns the `recommendations` table. The API only reads it.

## Consequences
The briefing is empty until the worker has run after a user verifies.
