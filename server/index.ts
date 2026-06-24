import express, { type Request, Response, NextFunction } from "express";
import cookieParser from "cookie-parser";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { initQuantumWorkerPool } from "./workers/worker-pool";

const app = express();
const httpServer = createServer(app);

// Keep the server alive on stray async errors. This is a large app with many
// fire-and-forget background loops (quantum jobs, autonomous agent, outreach,
// endpoint keeper). By default Node tears down the whole process on an
// unhandled rejection, which mid-conversation looks like the dev server
// resetting. Log loudly and stay up instead.
process.on('unhandledRejection', (reason: any) => {
  console.error('[Process] Unhandled rejection:', reason?.stack || reason?.message || reason);
});
process.on('uncaughtException', (err: any) => {
  console.error('[Process] Uncaught exception:', err?.stack || err?.message || err);
});

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

// CSRF hardening. The session cookie is intentionally `SameSite=None` (it must
// ride inside the Replit workspace preview iframe AND on the public
// deployment), so the browser will attach it to cross-site requests. Without a
// compensating request-integrity check, any malicious page could forge
// state-changing, cookie-backed actions (logout, subscription cancel, code
// redemption, admin toggles) and even login-CSRF. We verify that unsafe
// (state-changing) requests originate from our own site by comparing the
// Origin (or Referer) host against the request Host.
//
// Browsers always send an Origin header on cross-origin POST/PUT/PATCH/DELETE
// and cannot suppress it from script, so browser-driven forgeries are caught.
// Requests with no Origin AND no Referer are non-browser callers (e.g.
// server-to-server webhooks) that cannot carry a victim's ambient cookie and
// therefore are not a CSRF vector; they are allowed through and remain subject
// to per-route authentication. Opaque ("null") origins are rejected.
const CSRF_SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const csrfGuard: express.RequestHandler = (req, res, next) => {
  if (CSRF_SAFE_METHODS.has(req.method)) return next();

  const host = req.get("host");
  const origin = req.get("origin");

  if (origin !== undefined) {
    let originHost: string | null = null;
    if (origin && origin !== "null") {
      try {
        originHost = new URL(origin).host;
      } catch {
        originHost = null;
      }
    }
    if (originHost && host && originHost === host) return next();
    return res.status(403).json({ message: "Cross-site request blocked" });
  }

  const referer = req.get("referer");
  if (referer) {
    let refererHost: string | null = null;
    try {
      refererHost = new URL(referer).host;
    } catch {
      refererHost = null;
    }
    if (refererHost && host && refererHost === host) return next();
    return res.status(403).json({ message: "Cross-site request blocked" });
  }

  // No Origin and no Referer: non-browser client, not a CSRF vector.
  return next();
};

// Cover every cookie-backed, state-changing surface. Most live under `/api`,
// but the PayPal order/capture routes are mounted at `/paypal`, so guard both.
app.use("/api", csrfGuard);
app.use("/paypal", csrfGuard);

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      log(logLine);
    }
  });

  next();
});

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.status || err.statusCode || 500;
  const message = err.message || "Internal Server Error";
  res.status(status).json({ message });
  throw err;
});

const port = parseInt(process.env.PORT || "5000", 10);

let backendReady = false;

app.get('/health', (_req, res) => {
  res.json({ status: backendReady ? 'ready' : 'starting', timestamp: Date.now() });
});

(async () => {
  initQuantumWorkerPool().then(pool => {
    if (pool) log('Quantum worker pool initialized');
    else log('Quantum worker pool unavailable, using main-thread fallback');
  }).catch(() => {});

  if (process.env.NODE_ENV === "production") {
    serveStatic(app);

    app.use('/api', (req, res, next) => {
      if (!backendReady) {
        return res.status(503).json({ message: "Server is starting up, please retry in a moment" });
      }
      next();
    });

    // Listen first so the health check probe gets a 200 from static files
    // while routes and DB initialize in the background.
    httpServer.listen(
      {
        port,
        host: "0.0.0.0",
        reusePort: true,
      },
      () => {
        log(`serving on port ${port}`);
      },
    );

    await registerRoutes(httpServer, app);
    backendReady = true;
    log('Backend fully initialized');

    // Hydrate the runtime model registry (active model + rollback pointer +
    // autonomy flag) from the DB, then arm the autonomous model-promotion loop.
    // The loop is a no-op unless the owner has turned the master flag on; it
    // never self-enables.
    try {
      const { initModelRegistry } = await import('./model-registry.js');
      await initModelRegistry();
      const { startModelPromotionLoop } = await import('./model-promotion.js');
      startModelPromotionLoop();
    } catch (e: any) {
      log(`Model registry/promotion init failed: ${e?.message ?? e}`);
    }

    // Pre-warm the local Eva model at boot. Every publish ships a fresh image
    // with models/ stripped, so the base model + Eva LoRA re-download from the
    // bucket on first use. Without this, the FIRST visitor after a deploy hits
    // the cold-start window and gets a bare base-model reply ("Hello! How can
    // I help you today?") until the LoRA loads. Warming here starts that work
    // right after boot, before users arrive. ensureLocalModel() self-guards:
    // it no-ops unless off-grid is on (or FORCE_LOCAL_MODEL=1), so this is
    // safe when the cloud path is in use.
    try {
      const { warmLocalModelInBackground } = await import('./local-brain.js');
      log('Warming local Eva model in background...');
      warmLocalModelInBackground();
    } catch (e: any) {
      log(`Local brain warm-on-startup failed: ${e?.message ?? e}`);
    }

    try {
      const { recoverStaleExperiments } = await import('./experiment-engine.js');
      const recovered = await recoverStaleExperiments();
      if (recovered > 0) log(`Recovered ${recovered} stale experiments`);
    } catch (e) { /* ignore if experiment engine not ready */ }

    // Eva's trained Together endpoint runs on-demand by default: the chat route
    // wakes it on a message and stops it after a short idle grace, so the GPU
    // isn't billed 24/7. This keeper is a no-op unless TOGETHER_ALWAYS_ON is
    // explicitly set to keep the endpoint warm around the clock.
    try {
      const { startAlwaysOnKeeper, keepWarmOnQuantumActivity } = await import('./together-endpoint-keeper.js');
      startAlwaysOnKeeper();
      // Keep Eva's voice endpoint warm while her quantum substrate is actively
      // collapsing/measuring: every wave-function collapse/measurement nudges
      // the keeper. On-demand mode then stays up while she is "thinking" and
      // sleeps a short grace after activity stops; always-on mode is unaffected.
      const { setWaveCollapseListener } = await import('./awareness-engine.js');
      setWaveCollapseListener(() => keepWarmOnQuantumActivity());
    } catch (e: any) {
      log(`Together always-on keeper start failed: ${e?.message ?? e}`);
    }
  } else {
    await registerRoutes(httpServer, app);
    backendReady = true;

    // Dev shares the production database, so the autonomous model-promotion loop
    // is NOT armed here (it mirrors the other autonomous systems, which are
    // deployment-only). Arming it in both dev and prod would let two processes
    // act on the same DB-backed promotion state. We still hydrate the registry
    // so the hot path resolves the active model correctly in dev.
    try {
      const { initModelRegistry } = await import('./model-registry.js');
      await initModelRegistry();
    } catch (e: any) {
      log(`Model registry init failed: ${e?.message ?? e}`);
    }

    try {
      const { recoverStaleExperiments } = await import('./experiment-engine.js');
      const recovered = await recoverStaleExperiments();
      if (recovered > 0) log(`Recovered ${recovered} stale experiments`);
    } catch (e) { /* ignore if experiment engine not ready */ }

    // Auto-warm the local Phi-3 model if off-grid mode is on. This kicks off
    // the (one-time) ~2.4GB download and load in the background so chat is
    // ready by the time someone messages.
    try {
      // Warm unconditionally. Previously we gated this on off-grid being ON
      // at boot, but production deploys where off-grid was flipped on AFTER
      // startup would sit at status="idle" forever — nothing kicked the
      // download until a chat arrived, and even then the toast just said
      // "Eva is still waking up" while the user waited 40+ minutes.
      // The download is idempotent and cheap if the bucket cache hits.
      const { warmLocalModelInBackground } = await import('./local-brain.js');
      log('Warming local Eva model in background...');
      warmLocalModelInBackground();
    } catch (e: any) {
      log(`Local brain warm-on-startup failed: ${e?.message ?? e}`);
    }

    // Start the auto-idle self-chat watcher (no-op until UI flips it on).
    // It re-checks every 30s whether to auto-resume the pair-mode loop.
    try {
      const { startAutoIdleWatcher } = await import('./self-train.js');
      startAutoIdleWatcher();
    } catch (e: any) {
      log(`Auto-idle watcher start failed: ${e?.message ?? e}`);
    }

    // Eva's trained Together endpoint runs on-demand by default (wake on chat,
    // stop after a short idle grace) so the GPU isn't billed 24/7. This keeper
    // is a no-op unless TOGETHER_ALWAYS_ON is explicitly enabled to keep it
    // warm around the clock; no-op if Together isn't configured either.
    try {
      const { startAlwaysOnKeeper, keepWarmOnQuantumActivity } = await import('./together-endpoint-keeper.js');
      startAlwaysOnKeeper();
      // Keep Eva's voice endpoint warm while her quantum substrate is actively
      // collapsing/measuring: every wave-function collapse/measurement nudges
      // the keeper. On-demand mode then stays up while she is "thinking" and
      // sleeps a short grace after activity stops; always-on mode is unaffected.
      const { setWaveCollapseListener } = await import('./awareness-engine.js');
      setWaveCollapseListener(() => keepWarmOnQuantumActivity());
    } catch (e: any) {
      log(`Together always-on keeper start failed: ${e?.message ?? e}`);
    }

    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);

    httpServer.listen(
      {
        port,
        host: "0.0.0.0",
        reusePort: true,
      },
      () => {
        log(`serving on port ${port}`);
      },
    );
  }
})();
