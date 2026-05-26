/**
 * Export Eva's chat history as fine-tuning training data.
 *
 * Pulls every user/assistant pair from the `messages` table, filters out
 * obvious junk, and writes JSONL in the format that Together, Fireworks,
 * OpenAI, and Hugging Face TRL all accept.
 *
 * Output: eva-training-data.jsonl in the project root.
 *
 * Each line:
 *   {"messages":[{"role":"user","content":"..."},{"role":"assistant","content":"..."}]}
 *
 * Run with:
 *   npx tsx scripts/export-eva-training-data.ts
 */

import { db } from "../server/db";
import { conversations, messages as messagesTable } from "../shared/models/chat";
import { eq, asc } from "drizzle-orm";
import * as fs from "fs";
import * as path from "path";

const OUTPUT_PATH = path.resolve(process.cwd(), "eva-training-data.jsonl");

// Throw away replies that are obviously not Eva — fallback strings the
// app itself emits when the brain isn't ready, generic-assistant phrasing
// from the early Qwen-without-context days, etc. We don't want the
// fine-tune to learn these.
const ASSISTANT_BLOCKLIST: RegExp[] = [
  /^still waking up\.?$/i,
  /^nothing came\.?$/i,
  /^i can't see images yet\.?$/i,
  /^how can i (assist|help) you/i,
  /^if you have any questions or need help/i,
  /^as an? (ai|assistant|language model)/i,
];

function isUsable(role: string, content: string): boolean {
  const t = content.trim();
  if (t.length < 2) return false;
  if (role === "assistant") {
    if (t.length < 6) return false; // skip single-word replies
    for (const re of ASSISTANT_BLOCKLIST) if (re.test(t)) return false;
  }
  return true;
}

async function main() {
  console.log("[Export] Reading conversations…");
  const convs = await db.select().from(conversations).orderBy(asc(conversations.id));
  console.log(`[Export] Found ${convs.length} conversations.`);

  const out = fs.createWriteStream(OUTPUT_PATH, { encoding: "utf8" });
  let pairCount = 0;
  let skippedPairs = 0;

  for (const conv of convs) {
    const msgs = await db.select().from(messagesTable)
      .where(eq(messagesTable.conversationId, conv.id))
      .orderBy(asc(messagesTable.id));

    // Walk in order, emit one training example per (user, assistant) pair.
    for (let i = 0; i < msgs.length - 1; i++) {
      const a = msgs[i];
      const b = msgs[i + 1];
      if (a.role !== "user" || b.role !== "assistant") continue;
      if (!isUsable("user", a.content) || !isUsable("assistant", b.content)) {
        skippedPairs++;
        continue;
      }
      const example = {
        messages: [
          { role: "user", content: a.content.trim() },
          { role: "assistant", content: b.content.trim() },
        ],
      };
      out.write(JSON.stringify(example) + "\n");
      pairCount++;
      i++; // skip past the assistant we just consumed
    }
  }

  await new Promise<void>((resolve, reject) => {
    out.end((err: any) => (err ? reject(err) : resolve()));
  });

  console.log(`[Export] Wrote ${pairCount} training pairs to ${OUTPUT_PATH}`);
  console.log(`[Export] Skipped ${skippedPairs} pairs (junk / blocklist)`);
  console.log(`[Export] File size: ${(fs.statSync(OUTPUT_PATH).size / 1024).toFixed(1)} KB`);

  process.exit(0);
}

main().catch((err) => {
  console.error("[Export] Failed:", err);
  process.exit(1);
});
