---
name: Chat session account isolation
description: Why chat history leaked across accounts on a shared browser, and the ownership rule that fixes it
---

Chat conversations are keyed by a client-minted `sessionId` (stored in
localStorage as `evaSessionId`, conversation title `session:${sessionId}`), not
by the authenticated account. The browser keeps one `evaSessionId` across
logout/login, so a second account on the same browser reused the first
account's sessionId and saw its chat history.

**Rule:** any route that reads/writes chat by sessionId must confirm the
matching conversation is owned by the current account before using that
session. If not owned, mint a fresh sessionId (the response already returns
`sessionId`, which the client persists). Both `POST /api/chat`
(`req.user.claims.sub`) and the public `GET /api/state` (read
`req.session.userId` directly, since that route has no `isAuthenticated`) route
through a shared `resolveOwnedSessionId(sessionId, userId, isAdmin)` helper.

**Why fail-closed on legacy null-owner rows:** a conversation with
`userId = null` cannot be attributed to anyone, so it must NOT be returned to
arbitrary callers (and the first authenticated viewer must not be allowed to
claim/backfill it, which would transfer ownership). Treat null-owner exactly
like foreign-owned: rotate to a fresh session. New sessions are safe because no
conversation row exists until the first authenticated write creates one with
the owner set.

**How to apply:** when adding any new endpoint that returns or appends chat
messages, run the sessionId through the same ownership gate; admins
(`ADMIN_USER_IDS`) bypass. On DB lookup error, fail closed (mint fresh) rather
than return a possibly-foreign session. `/api/chat/stream` and
`/api/eva/proactive/unread` already enforce strict owner === userId checks.
