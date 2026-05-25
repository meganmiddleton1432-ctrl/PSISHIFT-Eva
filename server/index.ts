// Write to stderr immediately so we know the process at least started,
// even if Replit's log shipper hasn't attached yet.
process.stderr.write(`[Boot] server/index.ts top of file reached, NODE_ENV=${process.env.NODE_ENV}, PORT=${process.env.PORT}, hasDB=${!!process.env.DATABASE_URL}\n`);

// Surface anything that would otherwise crash the container silently.
process.on('uncaughtException', (err) => {
  process.stderr.write(`[Boot] uncaughtException: ${err?.stack || err}\n`);
});
process.on('unhandledRejection', (reason) => {
  process.stderr.write(`[Boot] unhandledRejection: ${(reason as any)?.stack || reason}\n`);
});

import express, { type Request, Response, NextFunction } from "express";
import cookieParser from "cookie-parser";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";
import { createServer } from "http";
import { initQuantumWorkerPool } from "./workers/worker-pool";

const app = express();
const httpServer = createServer(app);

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
  try {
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

    try {
      const { recoverStaleExperiments } = await import('./experiment-engine.js');
      const recovered = await recoverStaleExperiments();
      if (recovered > 0) log(`Recovered ${recovered} stale experiments`);
    } catch (e) { /* ignore if experiment engine not ready */ }
  } else {
    await registerRoutes(httpServer, app);
    backendReady = true;

    try {
      const { recoverStaleExperiments } = await import('./experiment-engine.js');
      const recovered = await recoverStaleExperiments();
      if (recovered > 0) log(`Recovered ${recovered} stale experiments`);
    } catch (e) { /* ignore if experiment engine not ready */ }

    // Auto-warm the local Phi-3 model if off-grid mode is on. This kicks off
    // the (one-time) ~2.4GB download and load in the background so chat is
    // ready by the time someone messages.
    try {
      const { getOffGridMode, warmLocalModelInBackground } = await import('./local-brain.js');
      if (await getOffGridMode()) {
        log('Off-grid mode is on, warming local Phi-3 model in background...');
        warmLocalModelInBackground();
      }
    } catch (e: any) {
      log(`Local brain warm-on-startup failed: ${e?.message ?? e}`);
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
  } catch (e: any) {
    process.stderr.write(`[Boot] Fatal startup error: ${e?.stack || e}\n`);
    throw e;
  }
})();
