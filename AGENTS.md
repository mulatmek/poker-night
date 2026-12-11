# Poker Night development rules

- Start each change on a new feature branch. Merge into `main` only after testing and explicit user approval.

- Keep the product scoped to physical-game bookkeeping. No accounts, gameplay, payments, paid dependencies, or external credentials in source.
- Keep the product UI and user-facing errors in Hebrew with RTL layout, ILS formatting, and Asia/Jerusalem display time. Store timestamps in UTC.
- Model all money as integer agorot. Keep settlement logic pure, deterministic, and covered by examples and conservation tests. Reject completion on any discrepancy.
- Authorize every operation and isolate all data by game, including child records, sessions and real-time updates.
- Keep credentials out of logs, URLs and API responses. Hash access codes and administrator passwords with Argon2id.
- The approved exception for admin handoff links is a single-use secret in the URL fragment. Clear the fragment after reading it and keep the secret out of HTTP URLs, WhatsApp prefilled links, and browser storage.
- Keep player contacts, linked identities, group links, and communication history game-scoped and administrator-only. Use WhatsApp navigation only after an explicit user action.
- Serialize game writes, enforce optimistic versions and make purchase creation idempotent. Never silently replace another administrator's changes.
- Make schema changes with Alembic. Keep Docker, CI and the free-tier deployment guide aligned with the app.
- Run relevant tests after changes. Keep genuine failures visible and report anything that could not be verified.

## Shared working rules

- Keep changes small and readable. Reuse existing code and test helpers. Keep tests short and focused on behavior. Add a regression test when existing coverage would miss the bug.
- Get my explicit approval before using, enabling, or signing up for anything that can cost money, including paid tools, APIs, hosting, subscriptions, metered usage, and trials that can bill. State the expected cost and what triggers billing. Existing credentials do not grant approval. The project constraints above also apply.
- Check the working tree before editing and preserve unrelated work. Use existing project commands and avoid unrelated refactors or dependencies.
- Follow this project's `SECURITY.md`. When working from the shared programming workspace, also check `../skills/` for relevant workflows.
