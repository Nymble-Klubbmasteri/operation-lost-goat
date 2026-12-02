# Chrome performance audit — 3 December 2026

Production baseline: `1fc5e1ccbb1d4188a7e10d1d07d964b5bf4edf26`.

Read-only navigation covered the public home and members, and signed-in Strecka, Event, an event detail, Profil, Schema, Sortiment and admin user list. No purchases, profile saves or settings changes were performed. Measurements came from Chrome DevTools Network exports and a mobile Performance recording. Only aggregate measurements are committed; raw captures contain account data and must remain private.

## Findings

- Unthrottled desktop HTTP responses ranged from 247–893 ms across the signed-in pages. Events took 893 ms on the first observation and 329 ms on a repeat. These are response durations, **not** click-to-interactive measurements, and cannot distinguish cold starts from database latency.
- The public gallery requested 30 profile photos, including 15 invisible alternate photos: 663,985 bytes of unnecessary initial transfer. In the mobile member view, four invisible alternates accounted for 141,717 bytes.
- The dashboard requested `/api/auth/session` twice; both returned 404. Strecka already receives the authenticated ID and role from its server parent, so its client session provider and lookup are redundant.
- Balance and leaderboard panels awaited independent database reads sequentially. The event detail also waited for workers, reserves and picklist sequentially; name lookup issued one query per ID.
- Desktop requests indicated a Stockholm edge (`arn1`) and a Washington, D.C. function (`iad1`). The database region is unknown. Verify database/function placement together before changing hosting regions.

## Changes in this PR

Independent reads now start together in the balance panel, two leaderboards and event detail. Name lookup uses one bound array query per roster, preserving roster ordering, duplicate IDs, missing-user filtering and the existing failure fallback. Empty rosters do not query. Roles without a balance panel skip those reads altogether.

Strecka uses the server-provided identity without client session requests. Authentication still runs on the server and existing purchase handlers and pricing are unchanged. A dashboard route loading boundary provides immediate pending feedback on navigations that suspend.

No application cache, database schema, deployment region or package dependency changes are introduced. Reads remain fresh via existing `noStore()` calls. Parallelism reduces sequential waiting; it does not reduce the balance/leaderboard query count or prove the database can handle greater concurrency. Event name batching does reduce query count. Measure production response times and database load after deployment before considering further query aggregation or pool changes.

## Validation and limits

Deferred-promise component tests verify that all independent reads start before any completes; lookup tests cover binding, output projection, ordering, duplicates, missing users, empty rosters and errors. Existing streck submission and pricing tests cover the session cleanup. Required CI covers lint, formatting, TypeScript and tests; Vercel preview covers the production build.

The companion media PR includes fictional-data screenshots and a controlled eight-card Chrome comparison: 16 initially mounted images before, eight after, and nine after opening one alternate. Those are fixture results, not a deployed production benchmark.

The [sanitized baseline](./2026-12-03-baseline.json) records the observed requests. Mobile used a 390×844 CSS viewport, Fast 4G and 4× CPU slowdown, with browser cache disabled. Dashboard DOMContentLoaded was 540 ms and load 762 ms. The 2,816 ms selected trace interval is **not page load time**. LCP and INP were unavailable; the recording reported CLS 0. This small lab sample cannot establish typical user experience or a production speedup. Re-test on regular phones after deployment.
