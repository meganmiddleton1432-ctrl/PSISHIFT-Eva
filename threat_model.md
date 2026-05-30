# Threat Model

## Project Overview

This project is a public-facing React + Express application deployed on Replit. The backend is a large Node/TypeScript API in `server/routes.ts` with PostgreSQL persistence, session-based authentication, LLM integrations, external messaging/social integrations, Google Drive access, web crawling, and multiple autonomous or agentic control surfaces.

For production scans, the important distinction is that the marketing/demo-style visualization UI is low risk compared with the backend control plane. Many backend routes can start jobs, mutate persistent AI state, invoke external APIs, post to third-party accounts, or expose internal telemetry. The browser is untrusted; every sensitive API action must be enforced server-side.

## Assets

- **User accounts and sessions** — session cookies, account identifiers, purchase/subscription records, and saved conlangs. Compromise allows impersonation and access to user-scoped data.
- **Application secrets and third-party credentials** — session secret, API keys, social-media tokens, Google Drive credentials, LLM provider keys, database credentials. Compromise enables account takeover of external services or forgery of trusted backend actions.
- **Persistent AI state and memories** — internal memories, autonomy state, self-model prompt material, experiment state, training data, and other persisted model-side data. Unauthorized mutation can corrupt system behavior or leak private content.
- **External-service authority** — the server can send email, post to X/Instagram/Discord/Telegram/Reddit, upload or delete Google Drive files, and make outbound requests. Abuse directly creates real-world impact and spend.
- **Backups and internal telemetry** — backup artifacts, infrastructure/resource status, sandbox violations, internal prompts, and system/service state. These reveal sensitive operational details and may contain user or secret-adjacent information.

## Trust Boundaries

- **Browser to Express API** — the client is untrusted. Any endpoint that changes state, triggers jobs, or exposes internal data must authenticate and authorize server-side.
- **Express API to PostgreSQL** — the API has direct write access to persistent data. Route-level auth failures or injection bugs can become full data compromise.
- **Express API to external providers** — the server holds powerful credentials for LLMs, email, social platforms, Google Drive, CAPTCHA solving, scraping, and quantum providers. Public access to these actions is equivalent to giving attackers those integrations.
- **Public vs authenticated routes** — the public deployment is internet reachable. Any route missing `isAuthenticated` should be treated as attacker-reachable unless there is another production guard.
- **Production vs dev-only controls** — some training routes are behind `devOnly`; these should normally be ignored in production unless a bypass exists. By contrast, the large set of non-`devOnly` agentic routes must be treated as production reachable.

## Scan Anchors

- Production entry points: `server/index.ts`, `server/routes.ts`, `server/replit_integrations/auth/`
- Highest-risk code areas: `server/routes.ts`, `server/autonomous-agent.ts`, `server/infrastructure-engine.ts`, `server/outreach.ts`, `server/outreach/*`, `server/backup-engine.ts`, `server/security-sandbox.ts`
- Public surface: most routes in `server/routes.ts` unless explicitly protected with `isAuthenticated`
- Authenticated surface: purchases, saved conlangs, chat, some voice/TTS and feature-flag routes
- Usually dev-only: self-train / DPO / training-pair routes guarded by `devOnly`

## Current Scan Notes

- Confirmed production-risk concentration remains broken function-level access control on public routes in `server/routes.ts`; repeated scans should prioritize route groups that call powerful tools or third-party integrations without `isAuthenticated`.
- Public backup and self-model/memory endpoints materially raise the impact of other bugs because they expose source, internal prompt material, and repo-stored secret/session files when present in the workspace.
- Repo-stored credentials should be treated as production-relevant whenever any route can disclose workspace files; if source disclosure is fixed and the secrets are rotated out of the tree, future scans can downgrade time spent on standalone secret-file review.
- Authenticated routes remain in scope for CSRF review because the main session cookie is intentionally cross-site (`SameSite=None`) and the application does not currently rely on explicit CSRF tokens or origin checks.
- Public provider-backed routes now clearly extend beyond outreach: email relay, CAPTCHA solving, Google Drive administration, and quantum/experiment job submission all remain production-reachable unless explicitly protected.
- Read-only telemetry routes are still worth checking when they expose sandbox policy, infrastructure layout, or other operator-only internals that can lower the cost of exploiting separate control-plane bugs.

## Threat Categories

### Spoofing

Session-based authentication is implemented in `server/replit_integrations/auth/replitAuth.ts`. The system must require a valid authenticated session for every route that accesses user data, changes persistent state, or invokes privileged integrations. Session secrets must be unpredictable and must never fall back to a known default in production.

### Tampering

This project exposes many state-changing APIs: autonomy controls, AI state mutation, experiments, quantum controls, backups, file upload/storage, and external-service actions. Public callers must not be able to alter persistent state, trigger jobs, or manipulate external accounts without authorization. Any client-supplied identifiers, file metadata, URLs, or operational parameters must be validated before use.

### Information Disclosure

The application stores and computes sensitive internal state, self-model prompts, memories, backups, service status, infrastructure data, and third-party credentials. Public routes must not disclose internal operational details, backup contents, user-scoped records, or secrets. Error messages and logs must avoid exposing implementation details or sensitive payloads.

### Denial of Service

Many routes trigger expensive work: LLM requests, experiments, quantum jobs, file handling, backups, outbound messaging, and autonomous loops. Public endpoints must be protected against unauthenticated abuse, repeated triggering, and oversized or high-frequency requests that can consume compute, rate limits, storage, or third-party quotas.

### Elevation of Privilege

The main project-specific risk is broken function-level access control. If an unauthenticated caller can reach infrastructure, backup, outreach, autonomy, or external-action endpoints, they effectively gain operator privileges. The server must enforce role-appropriate authorization before any action that can inspect system internals, execute privileged workflows, or spend external-service authority.
