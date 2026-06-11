import bcrypt from "bcryptjs";
import crypto from "crypto";
import session from "express-session";
import type { Express, RequestHandler } from "express";
import connectPg from "connect-pg-simple";
import { authStorage } from "./storage";
import { users } from "@shared/models/auth";
import { db } from "../../db";
import { eq } from "drizzle-orm";

declare module "express-session" {
  interface SessionData {
    userId: string;
  }
}

// Owner (admin) account ids. Kept in sync with ADMIN_USER_IDS in server/routes.ts
// and OWNER_USER_IDS in server/proactive-messaging.ts. Used by the owner-lockdown
// gate so only the owner can reach the app when lockdown is active.
export const OWNER_ADMIN_IDS = [
  "15734238",
  "4770b64a-6f4a-4741-a8f7-e463696f7900",
  "6419b5f9-3a0e-42e1-90d0-ed004b38bc3e",
];

// Resolve the session signing secret. NEVER fall back to a known, source-visible
// default: a guessable secret lets anyone forge a login cookie for any account.
// In production we fail closed (require the secret). In development we mint a
// random per-boot secret so local sessions still work without a configured value
// (they simply reset on restart) and we never reuse a public default.
function resolveSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length > 0) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SESSION_SECRET is required in production. Set it in Secrets and redeploy.",
    );
  }
  console.warn(
    "[auth] SESSION_SECRET not set; using a random dev-only secret (sessions reset on restart).",
  );
  return crypto.randomBytes(32).toString("hex");
}

// Paths that must stay reachable while locked down so anyone can authenticate
// or create an account. Sign-up is part of the public product, so /api/register
// stays open alongside login/logout.
const LOCKDOWN_ALLOW_PATHS = new Set([
  "/api/login",
  "/api/logout",
  "/api/register",
]);

// Public product surface. When the app is locked down, these routes stay
// reachable for the general public: signing up, chatting with Eva, buying and
// spending credits, speech, payments, and the Glyph / conlang studio. Routes
// that need a logged-in account keep their own isAuthenticated guard, so this
// list only opens the door to that per-route check, it does not remove it.
// Anything NOT listed here stays owner-only (deny by default), which keeps all
// of the powerful operator controls private. Paths are compared in lowercase
// with any trailing slash already stripped.
const PUBLIC_LOCKDOWN_EXACT = new Set([
  // "who am I" check the client runs on load and right after login/register.
  // It has its own isAuthenticated guard, so anonymous callers get 401 and a
  // logged-in caller only ever sees their own account.
  "/api/auth/user",
  // Tells the caller their own admin/free-access status. The home and credit
  // store pages read it; it only reveals the caller's own status.
  "/api/access/status",
  "/api/eva/warm-status",
  "/api/analytics/event",
]);
// Matched as an exact path OR a prefix followed by "/", so "/api/conlang" never
// accidentally matches "/api/conlang-languages" (each public group is listed
// explicitly).
// WARNING for maintainers: any NEW route added under one of these prefixes
// becomes public automatically. If you add an operator/admin route, do NOT put
// it under a public prefix (give it its own path), or it will be reachable by
// the public when the app is locked down.
const PUBLIC_LOCKDOWN_PREFIXES = [
  "/api/chat",
  "/api/clear-chat",
  "/api/credits",
  "/api/conlang",
  "/api/conlang-languages",
  "/api/conlang-rooms",
  "/api/conlang-snapshots",
  "/api/glyph",
  "/api/studio",
  "/api/saved-conlangs",
  "/api/files",
  "/api/tts",
  "/api/stt",
  "/api/voice-call",
  "/api/subscription",
  "/api/purchases",
  "/api/discounts",
  "/api/paypal",
  "/api/share",
  "/api/state",
  "/api/quantum-mind",
];

function isPublicLockdownPath(path: string): boolean {
  if (PUBLIC_LOCKDOWN_EXACT.has(path)) return true;
  for (const prefix of PUBLIC_LOCKDOWN_PREFIXES) {
    if (path === prefix || path.startsWith(prefix + "/")) return true;
  }
  return false;
}

// Owner-only lockdown. When OWNER_LOCKDOWN === "true", every API request that is
// not part of the public product surface and is not from a logged-in owner is
// refused. The static frontend still loads, login/logout/register stay open,
// and the public routes above stay usable, but every powerful operator control
// (autonomy, backups, outreach, infrastructure, quantum jobs, code and runtime
// tools, self-model and memory, training, and so on) requires an owner session.
// NOTE: a STOLEN owner cookie would still pass; rotating SESSION_SECRET is what
// invalidates stolen cookies.
export const ownerLockdown: RequestHandler = (req, res, next) => {
  if (process.env.OWNER_LOCKDOWN !== "true") return next();
  // Normalize the path: Express routing is case-insensitive and tolerates a
  // trailing slash, so `/API/eva/...` or `/api/eva/` would otherwise slip past
  // a naive `startsWith("/api")` check while still matching a real route.
  let path = (req.path || "").toLowerCase();
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  if (!path.startsWith("/api")) return next();
  // Owners can reach everything.
  const userId = req.session?.userId;
  if (userId && OWNER_ADMIN_IDS.includes(userId)) return next();
  // Non-owners can reach the auth endpoints and the public product surface only.
  if (LOCKDOWN_ALLOW_PATHS.has(path)) return next();
  if (isPublicLockdownPath(path)) return next();
  return res
    .status(503)
    .json({ message: "This app is temporarily locked to the owner only." });
};

export function getSession() {
  const sessionTtl = 7 * 24 * 60 * 60 * 1000;
  const pgStore = connectPg(session);
  const sessionStore = new pgStore({
    conString: process.env.DATABASE_URL,
    createTableIfMissing: false,
    ttl: sessionTtl,
    tableName: "sessions",
  });
  // Both the Replit dev workspace (picard.replit.dev iframe) and the
  // production deployment (.replit.app) are served over HTTPS. The login
  // page is sometimes loaded inside a cross-origin iframe (the workspace
  // preview), where modern browsers will drop a cookie that doesn't have
  // `SameSite=None; Secure`. Setting both unconditionally keeps the
  // session cookie working in the workspace iframe AND on the public
  // deployment, while `trust proxy = 1` (set in setupAuth) lets express
  // see the proxy's HTTPS so `secure: true` doesn't reject the cookie.
  return session({
    secret: resolveSessionSecret(),
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      maxAge: sessionTtl,
    },
  });
}

export async function setupAuth(app: Express) {
  app.set("trust proxy", 1);
  app.use(getSession());
  app.use(ownerLockdown);

  app.post("/api/register", async (req, res) => {
    try {
      const { email, password, firstName, lastName } = req.body;
      if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
      }
      if (password.length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
      }

      const [existingUser] = await db.select().from(users).where(eq(users.email, email));
      if (existingUser) {
        return res.status(409).json({ message: "An account with this email already exists" });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const user = await authStorage.upsertUser({
        email,
        firstName: firstName || null,
        lastName: lastName || null,
        passwordHash,
      });

      req.session.userId = user.id;
      res.json({ id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName });
    } catch (error: any) {
      console.error("Registration error:", error);
      res.status(500).json({ message: "Registration failed" });
    }
  });

  app.post("/api/login", async (req, res) => {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required" });
      }

      const [user] = await db.select().from(users).where(eq(users.email, email));
      if (!user || !user.passwordHash) {
        return res.status(401).json({ message: "Invalid email or password" });
      }

      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) {
        return res.status(401).json({ message: "Invalid email or password" });
      }

      req.session.userId = user.id;
      res.json({ id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName });
    } catch (error: any) {
      console.error("Login error:", error);
      res.status(500).json({ message: "Login failed" });
    }
  });

  app.post("/api/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ message: "Logout failed" });
      }
      res.clearCookie("connect.sid");
      res.json({ message: "Logged out" });
    });
  });
}

// Owner account used only for the development-server convenience bypass below.
const DEV_OWNER_ID = "4770b64a-6f4a-4741-a8f7-e463696f7900";

export const isAuthenticated: RequestHandler = async (req, res, next) => {
  // Dev-server convenience: the workspace preview runs inside a cross-origin
  // iframe where browsers drop the `SameSite=None` login cookie, so logging in
  // there never "sticks" and Eva can't be tested without opening a separate
  // tab. We treat the caller as the owner so the app is usable straight from
  // the preview. This is FAIL-CLOSED: it requires the explicit opt-in env var
  // DEV_AUTH_BYPASS="true" (set only in the dev workspace, never in the
  // deployment) AND a non-production build AND lockdown off. The deployed app
  // never has DEV_AUTH_BYPASS, so even if another env value drifted, this can
  // never enable owner access in production. The live app still requires a
  // real login.
  if (
    process.env.DEV_AUTH_BYPASS === "true" &&
    process.env.NODE_ENV !== "production" &&
    process.env.OWNER_LOCKDOWN !== "true"
  ) {
    const uid = req.session.userId || DEV_OWNER_ID;
    (req as any).user = { claims: { sub: uid } };
    return next();
  }
  if (!req.session.userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }
  (req as any).user = { claims: { sub: req.session.userId } };
  next();
};
