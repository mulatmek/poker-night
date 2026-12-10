# Architecture and implementation plan

1. Set up the monorepo and PostgreSQL schema managed by Alembic.
2. Implement integer-agorot calculations and deterministic cash-pool settlement. Test conservation and the reference example.
3. Implement game-scoped Argon2id authentication, REST endpoints, audit events, write serialization, and durable idempotency.
4. Build the Hebrew RTL mobile UI for game creation, joining, and player and purchase management.
5. Add WebSocket invalidation, polling fallback, persisted settlement drafts, completion, and sharing.
6. Run PostgreSQL integration and Playwright flows, add CI, and document free-tier deployment.

## Design

FastAPI is authoritative. A PostgreSQL row lock serializes mutations per game. A version precondition prevents overwrites from stale clients. Retried purchase and player-create requests use a durable request ledger kept even when a purchase or player is deleted.

Game IDs and opaque bearer sessions are random. Session tokens are stored hashed in PostgreSQL and held by the client per game. Browser sessions expire after 180 days. The same administrator credential restores access on any device while the game exists. New games use a four-digit PIN. Existing passwords remain valid. Administrator login attempts are also capped across IP addresses for each game. The participant code is never returned by the API and can be supplied again to the share dialog. The browser sends WebSocket credentials in the first message to keep them out of URLs.

Expiry is derived from the timestamp and the completed status. Expired games retain records and can be extended and settled. A settlement draft is only visible to administrators. Completed settlement is derived from frozen player values and purchases. Only full game deletion removes completed financial records.

A single backend worker publishes game-scoped WebSocket invalidation events after commit. Clients fetch authoritative snapshots, refresh on reconnect, and poll while disconnected. The release image serves the web app, API, and WebSocket from one origin. On Render, the assigned HTTPS origin is trusted automatically. PostgreSQL is the durable store. Application objects live in a dedicated PostgreSQL schema so Supabase's public Data API does not expose them.

## Settlement

Each player has an immutable entry ID. Returning players get new IDs and distinct display names. Net profit is final chip value minus all purchases. The amount still owed or receivable is final chip value minus deferred purchases because the cash was prepaid. Settlement requires the total chip value, including exits, to equal the total purchased. The cash pool pays first, then debtors pay recipients in descending balance order with ID tie-breakers. The algorithm produces deterministic transfers without circular payments and does not attempt to find a global minimum.

PostgreSQL stores hashes and sessions. The frontend retains the bearer token per game in local storage and the participant code for sharing in session storage. The code is included only in the invitation text. The game URL contains only the game identifier. Administrator drafts are private and versioned. Unsaved browser edits are retained in the tab and never silently written over a newer database draft.
