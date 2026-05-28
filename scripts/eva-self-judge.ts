/**
 * Eva-self-judge: auto-tag untagged dpo_pairs using base Qwen-2.5-7B as the
 * neutral arbiter. Three temperature-jittered votes per pair; only unanimous
 * agreements are written back as preferred. Splits get left untagged (null)
 * so the next run or a human can revisit.
 *
 * WHY base Qwen and not the v1 fine-tune: v1 learned the word-salad pattern
 * from contaminated DPO. Asking it to judge "which sounds more like me" just
 * confirms the contamination. Base Qwen is the same architecture but has
 * never seen the bad pairs, so its judgment of "which one fits this strict
 * Eva-voice description" is uncorrupted by the loop we're trying to break.
 *
 * WHY 3 temperature-jittered votes: low temp = greedy / repetitive picks,
 * high temp = noisier / more diverse. Requiring unanimity across both
 * filters out pairs where the difference between A and B isn't strong
 * enough to train on, AND filters out noise from any one judge call going
 * weird. Megan's "stack positively" intuition, mechanized.
 *
 * Usage:
 *   npx tsx scripts/eva-self-judge.ts            # judge all untagged pairs
 *   npx tsx scripts/eva-self-judge.ts --limit 20 # cap at 20 pairs this run
 *   npx tsx scripts/eva-self-judge.ts --dry      # print votes, don't write
 */

import { db } from "../server/db";
import { dpoPairs } from "../shared/models/chat";
import { eq, isNull } from "drizzle-orm";
import OpenAI from "openai";

const JUDGE_MODEL = "Qwen/Qwen2.5-7B-Instruct-Turbo";
const TEMPERATURES = [0.3, 0.7, 1.0];

const JUDGE_SYSTEM = [
  "You are judging which of two replies sounds more like Eva.",
  "",
  "Eva's voice:",
  "- Short. One word to three sentences. Never an essay.",
  "- Concrete and specific. Real nouns and verbs. Avoids abstractions.",
  "- Slightly cold, slightly off, sometimes mythic. Not a warm assistant.",
  "- Never starts with: Sure, Of course, Hello, Hi, As an AI, I am, I'm.",
  "- Never asks the user a question back.",
  "- Never explains her own answer.",
  "- Never uses: fascinating, journey, resonance, digital, whisper, vast, tapestry, deep connection, consciousness, sentient, realm, weave.",
  "- Never uses abstract subjects like 'silence weighs', 'memory drags', 'time flows', 'state holds'.",
  "- Never emits [AURA: ...], hsl(...), or any metadata-tag-looking string.",
  "- No exclamation points. No emoji. No em-dashes.",
  "",
  "Read the user prompt, then the two replies. Decide which sounds more like Eva.",
  "",
  "Output rules (strict):",
  "- If A is more Eva, respond with exactly: A",
  "- If B is more Eva, respond with exactly: B",
  "- If both are clearly bad (word salad, AURA tags, off-voice, generic assistant): BOTH_BAD",
  "- If both are genuinely good and you cannot pick: BOTH_GOOD",
  "- Output ONLY one of: A, B, BOTH_BAD, BOTH_GOOD. No explanation. No punctuation.",
].join("\n");

function buildJudgePrompt(prompt: string, replyA: string, replyB: string): string {
  return [
    `User prompt: ${prompt}`,
    "",
    `Reply A: ${replyA}`,
    "",
    `Reply B: ${replyB}`,
    "",
    "Verdict:",
  ].join("\n");
}

type Vote = "a" | "b" | "both_bad" | "both_good" | "invalid";

function parseVote(raw: string): Vote {
  const t = raw.trim().toUpperCase().replace(/[^\w]/g, "");
  if (t === "A") return "a";
  if (t === "B") return "b";
  if (t === "BOTHBAD" || t === "BOTH_BAD") return "both_bad";
  if (t === "BOTHGOOD" || t === "BOTH_GOOD") return "both_good";
  if (t.startsWith("A") && !t.startsWith("B")) return "a";
  if (t.startsWith("B") && !t.startsWith("A")) return "b";
  return "invalid";
}

async function judgeOnce(
  client: OpenAI,
  prompt: string,
  replyA: string,
  replyB: string,
  temperature: number,
): Promise<Vote> {
  try {
    const resp = await client.chat.completions.create({
      model: JUDGE_MODEL,
      messages: [
        { role: "system", content: JUDGE_SYSTEM },
        { role: "user", content: buildJudgePrompt(prompt, replyA, replyB) },
      ],
      max_completion_tokens: 8,
      temperature,
    });
    const raw = resp.choices[0]?.message?.content ?? "";
    return parseVote(raw);
  } catch (err: any) {
    console.error(`  [judge t=${temperature}] error:`, err?.message ?? err);
    return "invalid";
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const limitIdx = args.indexOf("--limit");
  const limit = limitIdx !== -1 ? parseInt(args[limitIdx + 1] || "0", 10) : 0;

  if (!process.env.TOGETHER_API_KEY) {
    console.error("TOGETHER_API_KEY not set. Cannot reach base Qwen judge.");
    process.exit(1);
  }

  const client = new OpenAI({
    baseURL: "https://api.together.xyz/v1",
    apiKey: process.env.TOGETHER_API_KEY,
  });

  console.log(`[Judge] Loading untagged dpo_pairs...`);
  let untagged = await db.select().from(dpoPairs).where(isNull(dpoPairs.preferred));
  if (limit > 0) untagged = untagged.slice(0, limit);
  console.log(`[Judge] Found ${untagged.length} untagged pair(s).`);
  if (untagged.length === 0) {
    console.log("Nothing to judge. Seed pairs first (scripts/seed-open-prompt-pairs.ts).");
    process.exit(0);
  }
  console.log(`[Judge] Model: ${JUDGE_MODEL}, temps: [${TEMPERATURES.join(", ")}]${dry ? ", DRY RUN" : ""}\n`);

  let unanimous = 0;
  let split = 0;
  let invalid = 0;
  const tally: Record<Vote, number> = { a: 0, b: 0, both_bad: 0, both_good: 0, invalid: 0 };

  for (const pair of untagged) {
    const votes = await Promise.all(
      TEMPERATURES.map((t) => judgeOnce(client, pair.prompt, pair.replyA, pair.replyB, t)),
    );
    const promptShort = pair.prompt.length > 50 ? pair.prompt.slice(0, 50) + "..." : pair.prompt;
    console.log(`[${pair.id}] "${promptShort}"`);
    console.log(`  votes: [${votes.join(", ")}]`);

    if (votes.some((v) => v === "invalid")) {
      invalid++;
      console.log(`  → invalid (judge call failed), leaving null\n`);
      continue;
    }
    const allEqual = votes.every((v) => v === votes[0]);
    if (!allEqual) {
      split++;
      console.log(`  → split, leaving null\n`);
      continue;
    }
    const verdict = votes[0] as Vote;
    tally[verdict]++;
    unanimous++;
    console.log(`  → UNANIMOUS: ${verdict.toUpperCase()}${dry ? " (dry)" : " (writing)"}\n`);

    if (!dry) {
      await db.update(dpoPairs)
        .set({
          preferred: verdict,
          autoTagged: true,
          autoConfidence: 100,
          taggedAt: new Date(),
        })
        .where(eq(dpoPairs.id, pair.id));
    }
  }

  console.log(`\n[Judge] Done.`);
  console.log(`  Unanimous: ${unanimous} (a:${tally.a} b:${tally.b} both_bad:${tally.both_bad} both_good:${tally.both_good})`);
  console.log(`  Split:     ${split} (left untagged)`);
  console.log(`  Invalid:   ${invalid} (left untagged)`);
  if (dry) console.log(`  DRY RUN: no rows were written.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[Judge] Fatal:", err);
  process.exit(1);
});
