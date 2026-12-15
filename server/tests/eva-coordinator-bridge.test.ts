import express from "express";
import { createServer, type Server } from "node:http";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// Keep inference deterministic while exercising the real Express routes and
// PostgreSQL inbox. This proves routing/DB behavior, not that a GGUF model ran.
vi.mock("../local-brain", () => ({
  cloudReply: vi.fn(),
  localLLMReply: vi.fn(),
  getOffGridMode: vi.fn(),
  routedReply: vi.fn(),
}));

// Use a direct pg Pool for these focused integration tests. Importing the app's
// full Drizzle schema would pull in unrelated legacy models not needed by this
// bridge table test.
vi.mock("../db", async () => {
  const { Pool } = await import("pg");
  return {
    pool: new Pool({ connectionString: process.env.DATABASE_URL }),
  };
});

import {
  cloudReply,
  getOffGridMode,
  localLLMReply,
  routedReply,
} from "../local-brain";
import { pool } from "../db";
import { registerEvaCoordinatorBridge } from "../eva-coordinator-bridge";

const SECRET = "bridge-test-secret-not-for-production";
const RUN_TAG = `bridge-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const createdPacketIds: string[] = [];

let server: Server;
let baseUrl: string;

async function post(
  path: string,
  body: unknown,
  authorization?: string,
): Promise<{ status: number; body: any }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify(body),
  });
  const responseBody = await response.json().catch(() => null);
  return { status: response.status, body: responseBody };
}

function packetId(suffix: string): string {
  const id = `${RUN_TAG}-${suffix}`;
  createdPacketIds.push(id);
  return id;
}

describe("Eva Coordinator bridge", () => {
  beforeAll(async () => {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL is required for bridge PostgreSQL integration tests");
    }

    process.env.EVA_COORDINATION_SECRET = SECRET;
    vi.mocked(getOffGridMode).mockResolvedValue(true);
    vi.mocked(routedReply).mockResolvedValue({
      reply: null,
      source: "local",
      score: 0,
    });
    vi.mocked(localLLMReply).mockResolvedValue(null);
    vi.mocked(cloudReply).mockResolvedValue(null);

    // Ensure the configured DB is reachable before opening the HTTP listener.
    await pool.query("SELECT 1");

    const app = express();
    app.use(express.json({ limit: "2mb" }));
    registerEvaCoordinatorBridge(app);

    server = createServer(app);
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Could not resolve the test HTTP listener address");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  }, 60000);

  beforeEach(() => {
    vi.mocked(localLLMReply).mockReset();
    vi.mocked(localLLMReply).mockResolvedValue(null);
    vi.mocked(cloudReply).mockReset();
    vi.mocked(cloudReply).mockResolvedValue(null);
    vi.mocked(routedReply).mockReset();
    vi.mocked(routedReply).mockResolvedValue({
      reply: null,
      source: "local",
      score: 0,
    });
    vi.mocked(getOffGridMode).mockReset();
    vi.mocked(getOffGridMode).mockResolvedValue(true);
  });

  afterAll(async () => {
    try {
      // Only remove rows created by this test run.
      const exists = await pool.query(
        "SELECT to_regclass('public.eva_bridge_inbox') AS table_name",
      );
      if (exists.rows[0]?.table_name) {
        await pool.query(
          "DELETE FROM eva_bridge_inbox WHERE packet_id LIKE $1",
          [`${RUN_TAG}%`],
        );
      }
    } finally {
      if (server) {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
      await pool.end().catch(() => {});
    }
  }, 60000);

  it("rejects missing and invalid credentials on every bridge endpoint", async () => {
    const cases: Array<[string, unknown]> = [
      ["/api/bridge/respond", { conversationId: "auth", messages: [{ role: "user", content: "hi" }] }],
      ["/api/bridge/inbox", { packetId: packetId("auth"), payload: { test: true } }],
      ["/api/bridge/inbox/claim", {}],
      ["/api/bridge/inbox/process-next", {}],
      [`/api/bridge/inbox/${RUN_TAG}-missing/ack`, { status: "processed" }],
    ];

    for (const [path, body] of cases) {
      expect((await post(path, body)).status, `missing auth: ${path}`).toBe(401);
      expect(
        (await post(path, body, "Bearer incorrect-secret")).status,
        `invalid auth: ${path}`,
      ).toBe(401);
    }
  });

  it("accepts valid respond credentials and never clouds out while off-grid", async () => {
    vi.mocked(routedReply).mockResolvedValueOnce({
      reply: "Eva local reply",
      source: "local",
      score: 0.8,
    });

    const success = await post(
      "/api/bridge/respond",
      {
        conversationId: `${RUN_TAG}-respond`,
        messages: [{ role: "user", content: "Give a test response." }],
      },
      `Bearer ${SECRET}`,
    );
    expect(success.status).toBe(200);
    expect(success.body).toMatchObject({
      conversationId: `${RUN_TAG}-respond`,
      reply: "Eva local reply",
      source: "local",
      offGrid: true,
    });

    vi.mocked(routedReply).mockResolvedValueOnce({
      reply: null,
      source: "cloud",
      score: 0,
    });
    const unavailable = await post(
      "/api/bridge/respond",
      {
        conversationId: `${RUN_TAG}-off-grid`,
        messages: [{ role: "user", content: "Try while local inference is unavailable." }],
      },
      `Bearer ${SECRET}`,
    );
    expect(unavailable.status).toBe(503);
    expect(unavailable.body.code).toBe("OFF_GRID_UNAVAILABLE");
    expect(cloudReply).not.toHaveBeenCalled();
  });

  it("creates an inbox table, enqueues idempotently, claims, and acknowledges in PostgreSQL", async () => {
    const id = packetId("lifecycle");
    const payload = { task: "review", nested: { safe: true } };

    const first = await post(
      "/api/bridge/inbox",
      { packetId: id, payload },
      `Bearer ${SECRET}`,
    );
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ packetId: id, status: "queued" });

    const duplicate = await post(
      "/api/bridge/inbox",
      { packetId: id, payload },
      `Bearer ${SECRET}`,
    );
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.duplicate).toBe(true);

    const stored = await pool.query(
      "SELECT payload, status, attempts FROM eva_bridge_inbox WHERE packet_id = $1",
      [id],
    );
    expect(stored.rows[0]).toMatchObject({
      payload,
      status: "queued",
      attempts: 0,
    });

    const claim = await post(
      "/api/bridge/inbox/claim",
      {},
      `Bearer ${SECRET}`,
    );
    expect(claim.status).toBe(200);
    expect(claim.body).toMatchObject({
      status: "processing",
      packet: { packetId: id, payload, attempts: 1 },
    });

    const ack = await post(
      `/api/bridge/inbox/${id}/ack`,
      { status: "processed" },
      `Bearer ${SECRET}`,
    );
    expect(ack.status).toBe(200);
    expect(ack.body).toMatchObject({ packet_id: id, status: "processed", attempts: 1 });

    const finalRow = await pool.query(
      "SELECT status, processed_at FROM eva_bridge_inbox WHERE packet_id = $1",
      [id],
    );
    expect(finalRow.rows[0].status).toBe("processed");
    expect(finalRow.rows[0].processed_at).toBeTruthy();
  });

  it("stores a local review from the worker and never calls cloud inference", async () => {
    const id = packetId("local-success");
    const review = "Review: scoped work, no production changes.";
    vi.mocked(localLLMReply).mockResolvedValueOnce(review);

    const enqueue = await post(
      "/api/bridge/inbox",
      { packetId: id, payload: { directive: "review this safely" } },
      `Bearer ${SECRET}`,
    );
    expect(enqueue.status).toBe(201);

    const processed = await post(
      "/api/bridge/inbox/process-next",
      {},
      `Bearer ${SECRET}`,
    );
    expect(processed.status).toBe(200);
    expect(processed.body).toMatchObject({
      packetId: id,
      status: "processed",
      source: "local",
      review,
    });
    expect(localLLMReply).toHaveBeenCalledOnce();
    expect(cloudReply).not.toHaveBeenCalled();

    const row = await pool.query(
      "SELECT status, result FROM eva_bridge_inbox WHERE packet_id = $1",
      [id],
    );
    expect(row.rows[0]).toMatchObject({
      status: "processed",
      result: { kind: "local_review", text: review },
    });
  });

  it("requeues work when local inference is unavailable and does not use cloud fallback", async () => {
    const id = packetId("local-unavailable");
    vi.mocked(localLLMReply).mockResolvedValueOnce(null);

    const enqueue = await post(
      "/api/bridge/inbox",
      { packetId: id, payload: { directive: "wait for local inference" } },
      `Bearer ${SECRET}`,
    );
    expect(enqueue.status).toBe(201);

    const processed = await post(
      "/api/bridge/inbox/process-next",
      {},
      `Bearer ${SECRET}`,
    );
    expect(processed.status).toBe(503);
    expect(processed.body).toMatchObject({
      code: "LOCAL_INFERENCE_UNAVAILABLE",
      packetId: id,
    });
    expect(cloudReply).not.toHaveBeenCalled();

    const row = await pool.query(
      "SELECT status, result FROM eva_bridge_inbox WHERE packet_id = $1",
      [id],
    );
    expect(row.rows[0].status).toBe("queued");
    expect(row.rows[0].result).toBeNull();
  });

  it("rejects oversized inbox payloads", async () => {
    const oversized = "x".repeat(65 * 1024);
    const result = await post(
      "/api/bridge/inbox",
      { packetId: packetId("oversized"), payload: { oversized } },
      `Bearer ${SECRET}`,
    );
    expect(result.status).toBe(413);
  });
});
