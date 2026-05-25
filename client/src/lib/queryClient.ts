import { QueryClient, QueryFunction } from "@tanstack/react-query";

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    throw new Error(`${res.status}: ${text}`);
  }
}

// Session ID management for privacy isolation
export function getSessionId(): string | null {
  return localStorage.getItem('evaSessionId');
}

export function setSessionId(sessionId: string): void {
  localStorage.setItem('evaSessionId', sessionId);
}

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function isStartingUp(res: Response): Promise<boolean> {
  if (res.status !== 503) return false;
  try {
    const clone = res.clone();
    const body = await clone.json();
    return typeof body?.message === 'string' && body.message.toLowerCase().includes('starting up');
  } catch {
    return false;
  }
}

export async function fetchWithStartupRetry(
  url: string,
  options: RequestInit,
  maxAttempts = 8,
  retryDelayMs = 2000,
): Promise<Response> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(url, options);
    if (await isStartingUp(res)) {
      await delay(retryDelayMs);
      continue;
    }
    return res;
  }
  return fetch(url, options);
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
): Promise<Response> {
  const headers: Record<string, string> = data ? { "Content-Type": "application/json" } : {};
  const sessionId = getSessionId();
  if (sessionId) {
    headers['X-Session-Id'] = sessionId;
  }

  const res = await fetchWithStartupRetry(url, {
    method,
    headers,
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
  });

  await throwIfResNotOk(res);
  return res;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    const headers: Record<string, string> = {};
    const sessionId = getSessionId();
    if (sessionId) {
      headers['X-Session-Id'] = sessionId;
    }

    const res = await fetchWithStartupRetry(queryKey.join("/") as string, {
      credentials: "include",
      headers,
    });

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    const data = await res.json();

    // Store session ID if returned by server
    if (data?.sessionId) {
      setSessionId(data.sessionId);
    }

    return data;
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
