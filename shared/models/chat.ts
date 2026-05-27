import { pgTable, serial, integer, text, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { sql } from "drizzle-orm";

export const conversations = pgTable("conversations", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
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
