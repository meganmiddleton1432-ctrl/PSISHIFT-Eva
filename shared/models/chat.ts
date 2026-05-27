import { pgTable, serial, integer, text, timestamp, boolean, varchar } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { sql } from "drizzle-orm";

export const conversations = pgTable("conversations", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  // Owner of this conversation. Nullable so legacy rows created before the
  // column existed still load; new rows always set it from req.user.claims.sub.
  // Used to scope per-user grounding lookups in user-fact-grounding so one
  // user's stored messages never leak into another user's prompt context.
  userId: varchar("user_id"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertConversationSchema = createInsertSchema(conversations).omit({
  id: true,
  createdAt: true,
});

export const insertMessageSchema = createInsertSchema(messages).omit({
  id: true,
  createdAt: true,
});

export type Conversation = typeof conversations.$inferSelect;
export type InsertConversation = z.infer<typeof insertConversationSchema>;
export type Message = typeof messages.$inferSelect;
export type InsertMessage = z.infer<typeof insertMessageSchema>;

// Megan tags assistant messages as either "eva" (sounded like Eva) or
// "reflex" (base-Qwen RLHF disclaimer). Used by the export script to build
// positive and negative training sets for the next fine-tune. One label
// per message; a new label for the same message overwrites the old one.
export const messageLabels = pgTable("message_labels", {
  messageId: integer("message_id").primaryKey().references(() => messages.id, { onDelete: "cascade" }),
  label: text("label").notNull(), // 'eva' | 'reflex'
  // True when the overnight self-train loop wrote this label (auto-judged
  // by the detector). False/null = Megan tagged it by hand. UI shows a
  // small ◇ on auto-tagged rows so she can spot-check them.
  autoTagged: boolean("auto_tagged").default(false).notNull(),
  // Raw 0-100 detector reflex score at the time of tagging. Lets the UI
  // sort auto-tagged entries by how confident the detector was (0 = very
  // Eva, 100 = very reflex). Null for hand-tagged rows.
  detectorScore: integer("detector_score"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export type MessageLabel = typeof messageLabels.$inferSelect;

// Paired training examples: when Megan tags a response as "reflex" and
// rewrites it the way Eva should have answered, that becomes a paired
// example (user prompt + bad reflex response + good eva rewrite). These
// are 2x as training-efficient as single positive examples because the
// model learns the contrast directly. messageId is optional — pairs can
// also be authored standalone.
export const trainingPairs = pgTable("training_pairs", {
  id: serial("id").primaryKey(),
  messageId: integer("message_id").references(() => messages.id, { onDelete: "set null" }),
  userPrompt: text("user_prompt").notNull(),
  badResponse: text("bad_response").notNull(),
  evaRewrite: text("eva_rewrite").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertTrainingPairSchema = createInsertSchema(trainingPairs).omit({
  id: true,
  createdAt: true,
});

export type TrainingPair = typeof trainingPairs.$inferSelect;
export type InsertTrainingPair = z.infer<typeof insertTrainingPairSchema>;

// DPO preference pairs. The self-train loop in "pair" mode generates TWO
// replies for the same prompt (one voice-anchored with exemplars, one raw)
// so Megan can pick which is more Eva. Same-prompt pairs are the only
// shape DPO training accepts. preferred is null until tagged.
//   - preferred='a' → replyA is chosen, replyB is rejected
//   - preferred='b' → replyB is chosen, replyA is rejected
//   - preferred='both_bad'  → drop the pair, neither is Eva
//   - preferred='both_good' → drop the pair, both work (no preference signal)
export const dpoPairs = pgTable("dpo_pairs", {
  id: serial("id").primaryKey(),
  prompt: text("prompt").notNull(),
  replyA: text("reply_a").notNull(),
  replyB: text("reply_b").notNull(),
  // Generation mode used for each side, e.g. 'anchored' (with exemplars) or
  // 'raw' (no exemplars). Stored so we can audit later whether A-vs-B
  // strategy is producing useful contrast.
  modeA: text("mode_a").notNull(),
  modeB: text("mode_b").notNull(),
  // null = untagged. Set by Eva auto-tagger (autoTagged=true) or Megan
  // via the pair-tagging UI (autoTagged=false). Megan's tag always wins.
  preferred: text("preferred"), // 'a' | 'b' | 'both_bad' | 'both_good' | null
  // True if Eva picked this herself via the detector. Megan's UI override
  // flips it to false (and the row counts as a confirmed human tag).
  autoTagged: boolean("auto_tagged").default(false).notNull(),
  // Confidence delta from the detector when Eva auto-picked: |scoreA - scoreB|.
  // Higher = stronger signal one side was more Eva than the other.
  autoConfidence: integer("auto_confidence"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
  taggedAt: timestamp("tagged_at"),
});

export type DpoPair = typeof dpoPairs.$inferSelect;
