---
name: Cross-page live signals need a global provider
description: Why an unread/notification signal must live above the router, not inside a page
---

Any "live signal that must persist while the user is elsewhere" (unread badge,
proactive-message indicator, notifications) cannot rely on an EventSource/SSE
subscription declared inside a route-mounted page — wouter unmounts that page on
navigation, closing the connection, so messages arriving on other pages are
missed entirely.

**Rule:** put the persistent SSE subscription in a provider mounted ABOVE the
`<Router/>` (App level), expose state via context, and render the indicator
globally.

**App-closed case:** SSE only covers an open tab. To catch messages that arrived
while the tab was closed, pair the live sub with a server endpoint that returns
items newer than a persisted read-marker (highest seen id in localStorage), and
seed the badge from it on mount.

**Why:** the proactive-message channel persists lone assistant rows (no
preceding user turn). The unread endpoint detects those by walking messages in
id order and flagging assistant rows whose previous row isn't a user turn.

**How to apply:** clear the badge ("read") only when the user is actually
viewing the surface (route match + document.visibilityState === 'visible' +
focus listener), and advance the persisted read-marker to the highest seen id so
the same item is never recounted. Keeping a page's own sub for live in-place
rendering alongside the global one is fine — they don't double-handle if the page
appends to its own list and the global one only counts.
