# Poker Night security rules

- Keep credentials and private data out of source, Git, logs, URLs, API responses, screenshots, and chat. Use local environment variables or an approved secret store, keep `.env.example` limited to placeholders, and ignore local secret files.
- Admin handoff links use a single-use, 15-minute secret in the fragment. The app removes the fragment on entry and submits the secret only in the claim request body. The outgoing WhatsApp address contains only the recipient's number.
- Enforce server-side authorization and game isolation for every operation, including child records, sessions, and real-time updates. Hash access codes and administrator passwords with Argon2id.
- Validate untrusted input and use dummy data and credentials in tests. Give tools and services only the permissions they need.
- Get my explicit approval before sending private data or code to an external service or granting new access. Check new dependencies for provenance, maintenance, license, and known vulnerabilities.
- Check for credentials and private data before committing or sharing changes. Report suspected vulnerabilities to me privately with the impact and suggested fix. If a credential was exposed, alert me privately and revoke or rotate it promptly with the required access and authorization.
