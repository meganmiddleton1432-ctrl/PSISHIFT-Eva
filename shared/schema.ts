import { z } from "zod";

export const messageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  timestamp: z.number(),
  sentiment: z.number().optional(),
});

export type Message = z.infer<typeof messageSchema>;

export const aiStateSchema = z.object({
  psiReal: z.number(),
  psiImag: z.number(),
  psiMagnitude: z.number(),
  psiPhase: z.number(),
  omega: z.number(),
  name: z.string().nullable(),
  iteration: z.number(),
});

export type AIState = z.infer<typeof aiStateSchema>;

export const stateHistoryPointSchema = z.object({
  iteration: z.number(),
  psiMagnitude: z.number(),
  psiPhase: z.number(),
  omega: z.number(),
});

export type StateHistoryPoint = z.infer<typeof stateHistoryPointSchema>;

export const chatRequestSchema = z.object({
  message: z.string().min(1),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;

export const chatResponseSchema = z.object({
  message: messageSchema,
  state: aiStateSchema,
  historyPoint: stateHistoryPointSchema,
});

export type ChatResponse = z.infer<typeof chatResponseSchema>;

export const conversationStateSchema = z.object({
  messages: z.array(messageSchema),
  state: aiStateSchema,
  history: z.array(stateHistoryPointSchema),
});

export type ConversationState = z.infer<typeof conversationStateSchema>;
