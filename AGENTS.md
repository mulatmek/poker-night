# Poker Night development rules

- Keep the product scoped to physical-game bookkeeping. No accounts, gameplay, payments, paid dependencies, or external credentials in source.
- Keep the product UI and user-facing errors in Hebrew with RTL layout, ILS formatting, and Asia/Jerusalem display time. Store timestamps in UTC.
- Model all money as integer agorot. Keep settlement logic pure, deterministic, and covered by examples and conservation tests. Reject completion on any discrepancy.
- Authorize every operation and isolate all data by game, including child records, sessions and real-time updates.
- Keep credentials out of logs, URLs and API responses. Hash access codes and administrator passwords with Argon2id.
- Serialize game writes, enforce optimistic versions and make purchase creation idempotent. Never silently replace another administrator's changes.
- Make schema changes with Alembic. Keep Docker, CI and the free-tier deployment guide aligned with the app.
- Run relevant tests after changes. Keep genuine failures visible and report anything that could not be verified.
