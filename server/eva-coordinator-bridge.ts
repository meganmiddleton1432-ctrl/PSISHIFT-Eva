import { timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import { z } from "zod";
import {
  cloudReply,
  getOffGridMode,
  routedReply,
  type ConversationTurn,
  type EvaCognitiveInput,
} from "./local-brain";

const requestSchema = z.object({
  conversationId: z.string().min(1).max(128),
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().min(1).max(8000),
  })).min(1).max(20),
});

function hasValidBridgeSecret(req: Request): boolean {
  const expected = process.env.EVA_COORDINATION_SECRET;
  const supplied = req.header("authorization")?.replace(/^Bearer\s+/i, "");
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

function toHistory(messages: Array<{ role: "user" | "assistant"; content: string }>): {
  currentMessage: string;
  history: ConversationTurn[];
} | null {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "user") return null;
  const prior = messages.slice(0, -1);
  const history: ConversationTurn[] = [];
  for (let i = 0; i < prior.length; i += 2) {
    const user = prior[i];
    const assistant = prior[i + 1];
    if (user?.role !== "user" || assistant?.role !== "assistant") return null;
    history.push({ user: user.content, assistant: assistant.content });
  }
  return { currentMessage: last.content, history };
}

const bridgeIntent: EvaCognitiveInput = {
  contentDirective: "",
  toneDirective: "",
  writingStyle: "",
  stance: "",
  hardwareSensoryDirective: "",
  selfModelSummary: "",
  relevantMemories: "",
  recentThoughts: "",
  keyPoints: [],
  lengthBudget: "medium",
};

/**
 * Authenticated server-to-server adapter for the Coordinator.
 * It uses Eva's existing router and honors off-grid mode: no cloud fallback
 * is permitted while off-grid is enabled.
 */
export function registerEvaCoordinatorBridge(app: Express): void {
  app.post("/api/bridge/respond", async (req: Request, res: Response) => {
    if (!hasValidBridgeSecret(req)) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid request", details: parsed.error.flatten() });
    }

    const normalized = toHistory(parsed.data.messages);
    if (!normalized) {
      return res.status(400).json({ error: "Messages must alternate user/assistant and end with a user message." });
    }

    try {
      const offGrid = await getOffGridMode();
      const local = await routedReply(
        normalized.currentMessage,
        bridgeIntent,
        normalized.history,
      );

      if (local.reply) {
        return res.json({
          conversationId: parsed.data.conversationId,
          reply: local.reply,
          source: local.source,
          offGrid,
        });
      }

      // Critical privacy invariant: off-grid requests never reach a hosted model.
      if (offGrid) {
        return res.status(503).json({
          code: "OFF_GRID_UNAVAILABLE",
          error: "Eva's local reply engine is not ready; cloud fallback is disabled in off-grid mode.",
        });
      }

      const cloud = await cloudReply(
        normalized.currentMessage,
        bridgeIntent,
        normalized.history,
      );
      if (!cloud) {
        return res.status(503).json({
          code: "EVA_UNAVAILABLE",
          error: "Eva could not produce a reply right now.",
        });
      }

      return res.json({
        conversationId: parsed.data.conversationId,
        reply: cloud,
        source: "cloud",
        offGrid,
      });
    } catch (error) {
      console.error("[EvaCoordinatorBridge] request failed:", error);
      return res.status(500).json({ error: "Eva bridge request failed." });
    }
  });
}
