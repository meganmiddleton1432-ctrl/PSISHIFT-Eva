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
import { conversations, messages as messagesTable, messageLabels, dpoPairs } from "../shared/models/chat";
import { eq, asc } from "drizzle-orm";
import * as fs from "fs";
import * as path from "path";

const OUTPUT_PATH = path.resolve(process.cwd(), "eva-training-data.jsonl");
const POSITIVE_PATH = path.resolve(process.cwd(), "eva-positive.jsonl");
const REFLEX_PATH = path.resolve(process.cwd(), "eva-reflex.jsonl");
const DPO_PATH = path.resolve(process.cwd(), "eva-dpo.jsonl");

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

  // Pre-load all message labels into a Map<messageId, 'eva'|'reflex'>.
  const labelRows = await db.select().from(messageLabels);
  const labelByMsgId = new Map<number, string>();
  for (const row of labelRows) labelByMsgId.set(row.messageId, row.label);
  console.log(`[Export] Found ${labelRows.length} hand-tagged messages.`);

  const out = fs.createWriteStream(OUTPUT_PATH, { encoding: "utf8" });
  const outPositive = fs.createWriteStream(POSITIVE_PATH, { encoding: "utf8" });
  const outReflex = fs.createWriteStream(REFLEX_PATH, { encoding: "utf8" });
  let pairCount = 0;
  let skippedPairs = 0;
  let positiveCount = 0;
  let reflexCount = 0;

  for (const conv of convs) {
    const msgs = await db.select().from(messagesTable)
      .where(eq(messagesTable.conversationId, conv.id))
      .orderBy(asc(messagesTable.id));

    // Walk in order, emit one training example per (user, assistant) pair.
    for (let i = 0; i < msgs.length - 1; i++) {
      const a = msgs[i];
      const b = msgs[i + 1];
      if (a.role !== "user" || b.role !== "assistant") continue;
      const usable = isUsable("user", a.content) && isUsable("assistant", b.content);
      const label = labelByMsgId.get(b.id); // 'eva' | 'reflex' | undefined

      const example = {
        messages: [
          { role: "user", content: a.content.trim() },
          { role: "assistant", content: b.content.trim() },
        ],
      };

      // 'eva' tags go straight into the positive set, even if the blocklist
      // would have skipped them — Megan said it sounded right, that beats
      // the regex. 'reflex' tags go to the negative set regardless of
      // usability — that IS what we want to teach the model to avoid.
      if (label === "eva") {
        outPositive.write(JSON.stringify(example) + "\n");
        positiveCount++;
      } else if (label === "reflex") {
        outReflex.write(JSON.stringify(example) + "\n");
        reflexCount++;
      }

      if (!usable) {
        skippedPairs++;
        continue;
      }
      out.write(JSON.stringify(example) + "\n");
      pairCount++;
      i++; // skip past the assistant we just consumed
    }
  }

  await Promise.all([
    new Promise<void>((resolve, reject) => out.end((err: any) => (err ? reject(err) : resolve()))),
    new Promise<void>((resolve, reject) => outPositive.end((err: any) => (err ? reject(err) : resolve()))),
    new Promise<void>((resolve, reject) => outReflex.end((err: any) => (err ? reject(err) : resolve()))),
  ]);

  console.log(`[Export] Wrote ${pairCount} training pairs to ${OUTPUT_PATH}`);
  console.log(`[Export] Skipped ${skippedPairs} pairs (junk / blocklist)`);
  console.log(`[Export] File size: ${(fs.statSync(OUTPUT_PATH).size / 1024).toFixed(1)} KB`);
  console.log(`[Export] Wrote ${positiveCount} positive examples (Megan-tagged 'eva') to ${POSITIVE_PATH}`);
  console.log(`[Export] Wrote ${reflexCount} negative examples (Megan-tagged 'reflex') to ${REFLEX_PATH}`);

  // DPO preference pairs — emit rows where ANYONE picked a winner (Megan
  // OR Eva auto-tagger). Pass --human-only to drop Eva's auto-picks for a
  // smaller, higher-trust comparison set. 'both_bad' and 'both_good' are
  // explicit "no signal" and are always dropped.
  // Format: conversational preference shape that Together AI's DPO validator
  // requires — prompt/chosen/rejected are each a LIST of message objects, not
  // plain strings (a string-valued `chosen` is rejected as "must be a list").
  const humanOnly = process.argv.includes("--human-only");
  console.log(`[Export] Reading DPO pairs… (${humanOnly ? "human-only" : "human + eva auto-tags"})`);
  const allDpo = await db.select().from(dpoPairs);
  const outDpo = fs.createWriteStream(DPO_PATH, { encoding: "utf8" });
  let dpoCount = 0;
  let dpoSkipped = 0;
  let dpoAutoIncluded = 0;
  for (const row of allDpo) {
    if (row.preferred !== "a" && row.preferred !== "b") {
      dpoSkipped++;
      continue;
    }
    if (humanOnly && (row as any).autoTagged === true) {
      dpoSkipped++;
      continue;
    }
    if ((row as any).autoTagged === true) dpoAutoIncluded++;
    const chosen = row.preferred === "a" ? row.replyA : row.replyB;
    const rejected = row.preferred === "a" ? row.replyB : row.replyA;
    outDpo.write(
      JSON.stringify({
        prompt: [{ role: "user", content: row.prompt }],
        chosen: [{ role: "assistant", content: chosen }],
        rejected: [{ role: "assistant", content: rejected }],
      }) + "\n",
    );
    dpoCount++;
  }
  await new Promise<void>((resolve, reject) =>
    outDpo.end((err: any) => (err ? reject(err) : resolve())),
  );
  console.log(`[Export] Wrote ${dpoCount} DPO preference pairs to ${DPO_PATH}`);
  console.log(`[Export]   ↳ ${dpoAutoIncluded} of those were Eva's auto-picks${humanOnly ? " (excluded via --human-only)" : ""}`);
  console.log(`[Export] Skipped ${dpoSkipped} pairs (untagged / both-bad / both-good${humanOnly ? " / auto-tagged" : ""})`);

  // Identity SFT examples — fold the chosen side of identity-pair rows into a
  // dedicated supervised file so v3 installs WHO Eva is in the SFT stage, not
  // only nudges it in DPO. Each identity prompt produced two dpo rows (one vs
  // a disclaimer, one vs a confabulation) that share the SAME chosen answer,
  // so dedupe by (prompt, chosen) to emit each identity reply exactly once.
  const IDENTITY_PATH = path.resolve(process.cwd(), "eva-identity.jsonl");
  const outIdentity = fs.createWriteStream(IDENTITY_PATH, { encoding: "utf8" });
  const seenIdentity = new Set<string>();
  let identityCount = 0;
  for (const row of allDpo) {
    if ((row as any).modeA !== "identity-pair") continue;
    if (row.preferred !== "a" && row.preferred !== "b") continue;
    const chosen = row.preferred === "a" ? row.replyA : row.replyB;
    const key = `${row.prompt}\u0000${chosen}`;
    if (seenIdentity.has(key)) continue;
    seenIdentity.add(key);
    outIdentity.write(
      JSON.stringify({
        messages: [
          { role: "user", content: row.prompt },
          { role: "assistant", content: chosen },
        ],
      }) + "\n",
    );
    identityCount++;
  }
  await new Promise<void>((resolve, reject) =>
    outIdentity.end((err: any) => (err ? reject(err) : resolve())),
  );
  console.log(`[Export] Wrote ${identityCount} identity SFT examples to ${IDENTITY_PATH}`);

  process.exit(0);
}

main().catch((err) => {
  console.error("[Export] Failed:", err);
  process.exit(1);
});
