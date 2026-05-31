import { createContext, useContext, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";

/**
 * Tracks unread "Eva texted first" (proactive) messages so the user gets a
 * signal even when they are on another page or the app was closed when Eva
 * reached out.
 *
 * How it stays correct across the two cases the task cares about:
 *   - On another page: a single persistent SSE subscription lives here (App
 *     level), so it keeps receiving eva-message pushes even while the chat page
 *     (home) is unmounted. Each push that arrives while the user is NOT viewing
 *     the chat bumps the unread count.
 *   - App was closed: SSE was not connected, so nothing was counted live. On
 *     mount we ask the server for proactive messages newer than the highest
 *     message id we have already read (persisted in localStorage), and seed the
 *     badge from that.
 *
 * The badge clears (markRead) the moment the user is viewing the chat: either
 * they are already on "/" with the tab focused, or they navigate/return to it.
 */

const LAST_READ_KEY = "evaInboxLastReadId";
const UNREAD_KEY = "evaInboxUnread";

interface PersistedUnread {
  count: number;
  preview: string;
  latestId: number;
}

interface EvaInboxValue {
  unreadCount: number;
  preview: string;
  markRead: () => void;
}

const EvaInboxContext = createContext<EvaInboxValue>({
  unreadCount: 0,
  preview: "",
  markRead: () => {},
});

export function useEvaInbox(): EvaInboxValue {
  return useContext(EvaInboxContext);
}

function readLastReadId(): number {
  const raw = localStorage.getItem(LAST_READ_KEY);
  const n = raw ? parseInt(raw, 10) : 0;
  return Number.isFinite(n) ? n : 0;
}

function loadPersistedUnread(): PersistedUnread {
  try {
    const raw = localStorage.getItem(UNREAD_KEY);
    if (!raw) return { count: 0, preview: "", latestId: 0 };
    const parsed = JSON.parse(raw);
    return {
      count: Math.max(0, Number(parsed?.count) || 0),
      preview: typeof parsed?.preview === "string" ? parsed.preview : "",
      latestId: Math.max(0, Number(parsed?.latestId) || 0),
    };
  } catch {
    return { count: 0, preview: "", latestId: 0 };
  }
}

export function EvaInboxProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [location] = useLocation();
  const initial = typeof window !== "undefined" ? loadPersistedUnread() : { count: 0, preview: "", latestId: 0 };
  const [unreadCount, setUnreadCount] = useState(initial.count);
  const [preview, setPreview] = useState(initial.preview);

  // Highest proactive message id seen (read or unread). markRead advances the
  // persisted read marker to this so the same message is never re-counted.
  const latestIdRef = useRef<number>(initial.latestId);
  const locationRef = useRef(location);
  locationRef.current = location;

  const persistUnread = useCallback((count: number, prev: string, latestId: number) => {
    try {
      if (count > 0) {
        localStorage.setItem(UNREAD_KEY, JSON.stringify({ count, preview: prev, latestId }));
      } else {
        localStorage.removeItem(UNREAD_KEY);
      }
    } catch {
      // localStorage may be unavailable (private mode); the in-memory state is
      // still correct for this session.
    }
  }, []);

  const markRead = useCallback(() => {
    const latest = latestIdRef.current;
    try {
      const prevRead = readLastReadId();
      if (latest > prevRead) localStorage.setItem(LAST_READ_KEY, String(latest));
    } catch {}
    persistUnread(0, "", latest);
    setUnreadCount(0);
    setPreview("");
  }, [persistUnread]);

  const isViewingChat = useCallback(() => {
    return locationRef.current === "/" && (typeof document === "undefined" || document.visibilityState === "visible");
  }, []);

  // Ask permission once (non-blocking) so granted users get a native
  // notification. We never act on the result here; we only show notifications
  // later if permission ended up granted.
  useEffect(() => {
    if (!user) return;
    if (typeof Notification === "undefined") return;
    if (Notification.permission === "default") {
      try { Notification.requestPermission().catch(() => {}); } catch {}
    }
  }, [user]);

  // When the user is viewing the chat, clear the badge. Covers landing on "/"
  // and returning to a "/" tab after it regains focus.
  useEffect(() => {
    if (!user) return;
    if (isViewingChat()) markRead();
    const onVisible = () => { if (isViewingChat()) markRead(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [user, location, isViewingChat, markRead]);

  // App-was-closed catch-up: once we have a session id, ask the server for any
  // proactive messages newer than what we have read.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const sessionId = localStorage.getItem("evaSessionId");
    if (!sessionId) return;
    (async () => {
      try {
        const sinceId = readLastReadId();
        const res = await fetch(`/api/eva/proactive/unread?sessionId=${encodeURIComponent(sessionId)}&sinceId=${sinceId}`, {
          credentials: "include",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        const count = Math.max(0, Number(data?.count) || 0);
        const latest = data?.latest;
        if (count > 0 && latest) {
          latestIdRef.current = Math.max(latestIdRef.current, Number(latest.id) || 0);
          if (isViewingChat()) {
            markRead();
          } else {
            const prev = String(latest.content || "");
            setUnreadCount(count);
            setPreview(prev);
            persistUnread(count, prev, latestIdRef.current);
          }
        }
      } catch {
        // Offline or transient; the live SSE path still covers new messages.
      }
    })();
    return () => { cancelled = true; };
  }, [user, isViewingChat, markRead, persistUnread]);

  // Persistent SSE subscription. Stays connected across route changes (this
  // provider sits above the router), so proactive messages are received even
  // while the chat page is not mounted.
  useEffect(() => {
    if (!user) return;
    let es: EventSource | null = null;
    let cancelled = false;

    const open = (sessionId: string) => {
      if (cancelled) return;
      es = new EventSource(`/api/chat/stream?sessionId=${encodeURIComponent(sessionId)}`, { withCredentials: true });
      es.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data);
          if (payload?.type !== "eva-message" || !payload.message) return;
          const m = payload.message;
          const numericId = Number(m.id);
          if (Number.isFinite(numericId) && numericId > 0) {
            latestIdRef.current = Math.max(latestIdRef.current, numericId);
          }
          if (isViewingChat()) {
            markRead();
            return;
          }
          const content = String(m.content || "");
          setPreview(content);
          setUnreadCount((c) => {
            const next = c + 1;
            persistUnread(next, content, latestIdRef.current);
            return next;
          });
          // Optional native notification when the user has granted permission.
          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            try {
              const n = new Notification("Eva messaged you", {
                body: content.slice(0, 140),
                tag: "eva-proactive",
              });
              n.onclick = () => { try { window.focus(); } catch {}; window.location.href = "/"; };
            } catch {}
          }
        } catch {
          // ignore malformed events
        }
      };
      es.onerror = () => {
        // EventSource auto-reconnects; nothing to do.
      };
    };

    const sessionId = localStorage.getItem("evaSessionId");
    let waitForSession: ReturnType<typeof setInterval> | null = null;
    if (sessionId) {
      open(sessionId);
    } else {
      waitForSession = setInterval(() => {
        const sid = localStorage.getItem("evaSessionId");
        if (sid) {
          if (waitForSession) clearInterval(waitForSession);
          open(sid);
        }
      }, 1000);
    }

    return () => {
      cancelled = true;
      if (waitForSession) clearInterval(waitForSession);
      es?.close();
    };
  }, [user, isViewingChat, markRead, persistUnread]);

  return (
    <EvaInboxContext.Provider value={{ unreadCount, preview, markRead }}>
      {children}
    </EvaInboxContext.Provider>
  );
}
