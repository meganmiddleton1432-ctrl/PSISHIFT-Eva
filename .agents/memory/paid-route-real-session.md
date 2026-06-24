---
name: Paid/provider-spend routes need a real owner session
description: Why an owner-gated route that spends money must reject the dev auth bypass, not just check the owner id.
---

Any route that triggers a paid or provider-side spend (e.g. launching a Together
fine-tune) must require a REAL authenticated owner session, not just an
owner-id check. Checking `req.user.claims.sub ∈ ADMIN_USER_IDS` is NOT enough on
its own.

**Why:** the dev auth bypass (`DEV_AUTH_BYPASS=true` in the dev workspace) makes
`isAuthenticated` inject the owner id into `req.user` with NO login at all
(`uid = req.session.userId || DEV_OWNER_ID`). So a plain owner-id guard treats
any unauthenticated dev caller as the owner. That is acceptable for free actions
(status, generation, upload+estimate, the email-approval request, promotion) but
NOT for the actual paid launch, which has no email-token/PIN fallback.

**How to apply:** for the spend step, additionally require `req.session?.userId`
to be present and in `ADMIN_USER_IDS` (a real login). In this repo that is the
`{ requireRealSession: true }` option on `requireRetrainOwner`, used only by
`POST /api/eva-retrain/approve`. Eva (the AI) has no session and no token, so she
still cannot reach any of these paths.
