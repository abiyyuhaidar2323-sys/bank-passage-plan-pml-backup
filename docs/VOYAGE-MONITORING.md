# Monitoring Voyage PML

Implemented 7 November 2026. Entry: Fleet Tracking row → Voyage, or vessel mini popup → Voyage. Voyages share the existing Fleet Tracking account allowlist; public chart access is unchanged.

## Data and behavior

- `voyages` contains the latest assignment for each of the 74 VTS IDs. `voyage_events` retains snapshots of every successful state change. Conditional revision writes and event insertion run in an atomic D1 batch. An HTTP 409 never overwrites another user's change.
- Each voyage freezes route coordinates, names, source ID/revision (when available), snapshot time and chosen direction. Route replacement creates a new voyage ID; prior event snapshots remain.
- The existing Fleet Tracking response triggers progress updates. No extra CLS polling is introduced. Monitoring updates when the user refreshes tracking; it is not an unattended background service.
- Initial segment selection considers rhumb/Mercator segment distance and course inferred from sequential positions with at least 0.03 NM displacement, never sensor heading. Ambiguous matches require manual confirmation. Normal progress advances one sequential leg per new report, with arrival radius and passing checks. Large gaps or skipped legs require confirmation.
- Corridor default 0.5 NM, waypoint radius 0.15 NM and stale threshold 360 minutes are editable monitoring settings, not approved navigational limits. Off-track state clears below 90% of the corridor and warning below 70%, to reduce oscillation.
- ETA uses last position timestamp, direct connector distance to next WP, then remaining rhumb legs. Actual speed is the arithmetic mean of valid moving reports in the last 3 hours (at least two distinct timestamps). At zero/unknown speed actual ETA is unavailable. Stale/ambiguous/reverse states suppress both ETAs. Off-track estimates require route-rejoin confirmation. Planned ETA assumes immediate travel at planned speed; departure/target are stored voyage metadata, not elapsed waiting-time models.
- Only the selected vessel draws monitoring geometry. History-position popup explicitly labels the monitoring summary as latest position. The connector is not a safe-route calculation.

## Verification

- Automated regression suite: 36 passing tests (26 existing, 10 voyage tests), including 74 IDs, independent mocked users, reload, simultaneous revision writes, immutable route snapshot, lifecycle, inverse direction, endpoint handling, off-track hysteresis, duplicate report, zero/missing speed, old report, crossing ambiguity, waypoint passing, and cumulative UTC ETA.
- TypeScript noEmit and production build passed.
- Browser: actual project loaded. A local-only QA fixture used the real R40 Semarang–Satui bank route with explicitly simulated positions to exercise the production monitoring UI. At 390px iframe viewport: assignment, ETA table, close, switching to Patria 46 and keeping vessel routes separate worked. Desktop modal also worked.
- Native fullscreen could not be confirmed (`document.fullscreenElement` remained null). Physical iPhone/Safari not tested. Dialog is a descendant of the map wrapper for fullscreen compatibility.
- Fresh CLS verification blocked: direct VMS request returned HTTP 403; the production CLS endpoint returned HTTP 401 without a visitor login. No live voyage assignments were created during tests. Thus a real-position end-to-end voyage test remains outstanding.
- Local D1 tests use two simulated authenticated users, not two real browser sessions. Hosted migration is applied by Sites during deployment.

QA HTML fixtures are under tests/fixtures, never production public assets. Copy them temporarily to public with `_voyage-qa.html` / `_voyage-mobile-qa.html` names only for local QA; remove before packaging.
