import { useEffect, useRef, useCallback } from 'react';

function getSessionId(): string {
  let sid = sessionStorage.getItem('eva_session_id');
  if (!sid) {
    sid = crypto.randomUUID();
    sessionStorage.setItem('eva_session_id', sid);
  }
  return sid;
}

function getVisitorId(): string {
  let vid = localStorage.getItem('eva_visitor_id');
  if (!vid) {
    vid = crypto.randomUUID();
    localStorage.setItem('eva_visitor_id', vid);
  }
  return vid;
}

function sendEvent(data: Record<string, unknown>) {
  try {
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    navigator.sendBeacon('/api/analytics/event', blob);
  } catch {
    fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      keepalive: true,
    }).catch(() => {});
  }
}

export function useAnalytics() {
  const startTime = useRef(Date.now());
  const sessionId = useRef(getSessionId());
  const visitorId = useRef(getVisitorId());

  const trackPageView = useCallback((page: string) => {
    sendEvent({
      sessionId: sessionId.current,
      visitorId: visitorId.current,
      eventType: 'page_view',
      page,
      userAgent: navigator.userAgent,
      referrer: document.referrer || undefined,
    });
  }, []);

  const trackInteraction = useCallback((type: string, metadata?: Record<string, unknown>) => {
    sendEvent({
      sessionId: sessionId.current,
      visitorId: visitorId.current,
      eventType: 'interaction',
      page: window.location.pathname,
      metadata: { type, ...metadata },
      userAgent: navigator.userAgent,
    });
  }, []);

  const trackChatMessage = useCallback(() => {
    sendEvent({
      sessionId: sessionId.current,
      visitorId: visitorId.current,
      eventType: 'chat_message',
      page: window.location.pathname,
      userAgent: navigator.userAgent,
    });
  }, []);

  useEffect(() => {
    sendEvent({
      sessionId: sessionId.current,
      visitorId: visitorId.current,
      eventType: 'session_start',
      page: window.location.pathname,
      userAgent: navigator.userAgent,
      referrer: document.referrer || undefined,
    });

    trackPageView(window.location.pathname);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        const duration = Math.round((Date.now() - startTime.current) / 1000);
        sendEvent({
          sessionId: sessionId.current,
          visitorId: visitorId.current,
          eventType: 'session_end',
          page: window.location.pathname,
          sessionDuration: duration,
          userAgent: navigator.userAgent,
        });
      } else if (document.visibilityState === 'visible') {
        startTime.current = Date.now();
        sessionId.current = getSessionId();
        sendEvent({
          sessionId: sessionId.current,
          visitorId: visitorId.current,
          eventType: 'session_start',
          page: window.location.pathname,
          userAgent: navigator.userAgent,
        });
      }
    };

    const handleBeforeUnload = () => {
      const duration = Math.round((Date.now() - startTime.current) / 1000);
      sendEvent({
        sessionId: sessionId.current,
        visitorId: visitorId.current,
        eventType: 'session_end',
        page: window.location.pathname,
        sessionDuration: duration,
        userAgent: navigator.userAgent,
      });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [trackPageView]);

  return { trackPageView, trackInteraction, trackChatMessage };
}
