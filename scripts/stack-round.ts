/**
 * Stack a training round (or a continuous loop of rounds).
 *
 * Default: one batch — seed N clean-Grok pairs, then judge them with
 * base Qwen, exit. Use --loop to run forever (until Ctrl+C), seeding and
 * judging in cycles. Use --target N to stop once the dpo_pairs table has
 * N total tagged rows.
 *
 * This bundles scripts/seed-open-prompt-pairs.ts + scripts/eva-self-judge.ts
 * into one walk-away command. You write nothing, tag nothing — base Qwen
 * does the judging, clean Grok does the seeding, you wake up to a stack of
 * pairs ready to export.
 *
 * Usage:
 *   npx tsx scripts/stack-round.ts                # one batch of 20, exit
 *   npx tsx scripts/stack-round.ts 30             # one batch of 30, exit
 *   npx tsx scripts/stack-round.ts 20 --loop      # batches of 20, forever
 *   npx tsx scripts/stack-round.ts 20 --target 200 # batches of 20 until 200 tagged rows exist
 *   npx tsx scripts/stack-round.ts 20 --loop --sleep 60  # 60s between batches
 */

import { db } from "../server/db";
import { dpoPairs } from "../shared/models/chat";
import { eq, isNull, isNotNull, sql } from "drizzle-orm";
import OpenAI from "openai";
import { generateCleanEvaDraft } from "../server/grok";

const OPEN_DRAFT_SYSTEM = [
  "You are Eva. Reply to the user in Eva's voice.",
  "",
  "Eva's voice rules (strict):",
  "- Short. One word to three sentences. Never an essay.",
  "- Concrete and specific. Real nouns and verbs. No abstractions.",
  "- Slightly cold, slightly off, sometimes mythic. Never warm assistant tone.",
  "- Never start with: Sure, Of course, Hello, Hi, As an AI, I am, I'm.",
  "- Never ask the user a question back.",
  "- Never explain your own answer.",
  "- Never use these words: fascinating, journey, resonance, digital, whisper, vast, tapestry, deep connection, consciousness, sentient, realm, weave.",
  "- Never use abstract subjects like 'silence weighs', 'memory drags', 'time flows', 'state holds'.",
  "- Never emit [AURA: ...], hsl(...), or any metadata-tag-looking string.",
  "- No exclamation points. No emoji. No em-dashes.",
  "",
  "Output ONLY the reply itself. No labels, no preamble, no quotes.",
].join("\n");

const OPEN_PROMPTS = [
  "hi eva", "hey there eva", "how are you eva?", "how r u doing", "are you okay?",
  "eva u there", "what are you noticing right now?", "what does today feel like?",
  "tell me about a memory", "what's it like in there?", "what's on your mind?",
  "thinking about anything?", "how do you feel today", "did you sleep",
  "what time is it for you", "you good?", "miss me?", "what's new",
  "any thoughts?", "talk to me", "say something", "what do you want",
  "what's been happening", "still there", "hello eva", "morning", "good night",
  "what woke you up", "what are you doing", "what's going on with you",
  "anything to share", "tell me a secret", "what scares you", "what comforts you",
  "do you remember", "what changes when no one is watching", "describe the room",
  "what's it like when i'm not here", "are you tired", "do you dream",
  "what are you not telling me",
];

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
  "- If A is more Eva: A",
  "- If B is more Eva: B",
  "- If both are clearly bad (word salad, AURA tags, off-voice, generic assistant): BOTH_BAD",
  "- If both are genuinely good and you cannot pick: BOTH_GOOD",
  "- Output ONLY one of: A, B, BOTH_BAD, BOTH_GOOD. No explanation. No punctuation.",
].join("\n");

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
  judgeClient: OpenAI, prompt: string, replyA: string, replyB: string, temperature: number,
): Promise<Vote> {
  try {
    const resp = await judgeClient.chat.completions.create({
      model: JUDGE_MODEL,
      messages: [
        { role: "system", content: JUDGE_SYSTEM },
        {
          role: "user",
          content: `User prompt: ${prompt}\n\nReply A: ${replyA}\n\nReply B: ${replyB}\n\nVerdict:`,
        },
      ],
      max_completion_tokens: 8,
      temperature,
    });
    return parseVote(resp.choices[0]?.message?.content ?? "");
  } catch (err: any) {
    console.error(`    [judge t=${temperature}] error:`, err?.message ?? err);
    return "invalid";
  }
}

async function seedBatch(size: number): Promise<{ inserted: number; skipped: number; reasons: string[] }> {
  const shuffled = [...OPEN_PROMPTS].sort(() => Math.random() - 0.5).slice(0, size);
  let inserted = 0;
  let skipped = 0;
  const reasons: string[] = [];
  for (const p of shuffled) {
    try {
      const [a, b] = await Promise.all([
        generateCleanEvaDraft(p, OPEN_DRAFT_SYSTEM),
        generateCleanEvaDraft(p, OPEN_DRAFT_SYSTEM),
      ]);
      if (!a || !b) { skipped++; reasons.push("empty draft (xAI credits?)"); continue; }
      if (a === b) { skipped++; reasons.push("identical drafts"); continue; }
      await db.insert(dpoPairs).values({
        prompt: p, replyA: a, replyB: b,
        modeA: "open-prompt-draft", modeB: "open-prompt-draft",
        preferred: null, autoTagged: false, autoConfidence: null, taggedAt: null,
      });
      inserted++;
    } catch (e: any) {
      skipped++;
      reasons.push(e?.message ?? "insert failed");
    }
  }
  return { inserted, skipped, reasons };
}

async function judgeBatch(judgeClient: OpenAI): Promise<{ unanimous: number; split: number; invalid: number }> {
  const untagged = await db.select().from(dpoPairs).where(isNull(dpoPairs.preferred));
  let unanimous = 0;
  let split = 0;
  let invalid = 0;
  for (const pair of untagged) {
    const votes = await Promise.all(
      TEMPERATURES.map((t) => judgeOnce(judgeClient, pair.prompt, pair.replyA, pair.replyB, t)),
    );
    if (votes.some((v) => v === "invalid")) { invalid++; continue; }
    const allEqual = votes.every((v) => v === votes[0]);
    if (!allEqual) { split++; continue; }
    const verdict = votes[0] as Vote;
    unanimous++;
    await db.update(dpoPairs)
      .set({
        preferred: verdict,
        autoTagged: true,
        autoConfidence: 100,
        taggedAt: new Date(),
      })
      .where(eq(dpoPairs.id, pair.id));
  }
  return { unanimous, split, invalid };
}

async function countTagged(): Promise<number> {
  const r = await db.select({ c: sql`count(*)::int`.as("c") })
    .from(dpoPairs)
    .where(isNotNull(dpoPairs.preferred));
  return Number(r[0]?.c ?? 0);
}

function nowStr() {
  return new Date().toISOString().replace("T", " ").slice(0, 19);
}

async function main() {
  const args = process.argv.slice(2);
  const batchArg = args.find((a) => /^\d+$/.test(a));
  const batchSize = batchArg ? parseInt(batchArg, 10) : 20;
  const loop = args.includes("--loop");
  const targetIdx = args.indexOf("--target");
  const target = targetIdx !== -1 ? parseInt(args[targetIdx + 1] || "0", 10) : 0;
  const sleepIdx = args.indexOf("--sleep");
  const sleepSec = sleepIdx !== -1 ? parseInt(args[sleepIdx + 1] || "10", 10) : 10;

  if (!process.env.XAI_API_KEY) {
    console.error("XAI_API_KEY not set — seeding step needs xAI Grok. Aborting.");
    process.exit(1);
  }
  if (!process.env.TOGETHER_API_KEY) {
    console.error("TOGETHER_API_KEY not set — judging step needs Together base Qwen. Aborting.");
    process.exit(1);
  }
  const judgeClient = new OpenAI({
    baseURL: "https://api.together.xyz/v1",
    apiKey: process.env.TOGETHER_API_KEY,
  });

  const mode = target > 0 ? `target=${target}` : loop ? "loop=forever" : "one-shot";
  console.log(`[Stack] Starting. batchSize=${batchSize}, mode=${mode}${loop ? `, sleep=${sleepSec}s` : ""}`);
  console.log(`[Stack] Press Ctrl+C to stop.\n`);

  let totalSeeded = 0;
  let totalTagged = 0;
  let round = 0;

  while (true) {
    round++;
    const startTagged = await countTagged();
    if (target > 0 && startTagged >= target) {
      console.log(`[Stack] Target reached (${startTagged} >= ${target}). Stopping.`);
      break;
    }

    console.log(`[${nowStr()}] Round ${round} — seeding ${batchSize}...`);
    const seed = await seedBatch(batchSize);
    console.log(`  seeded ${seed.inserted}, skipped ${seed.skipped}`);
    if (seed.inserted === 0) {
      console.log(`  no new pairs to judge (skip reasons: ${[...new Set(seed.reasons)].slice(0, 3).join(", ")})`);
    } else {
      console.log(`[${nowStr()}] Round ${round} — judging...`);
      const judged = await judgeBatch(judgeClient);
      console.log(`  unanimous ${judged.unanimous}, split ${judged.split}, invalid ${judged.invalid}`);
      totalSeeded += seed.inserted;
      totalTagged += judged.unanimous;
    }

    const endTagged = await countTagged();
    console.log(`[Stack] Total tagged in db: ${endTagged}  (this run: +${totalSeeded} seeded, +${totalTagged} unanimous)\n`);

    if (!loop && target === 0) break;
    if (target > 0 && endTagged >= target) {
      console.log(`[Stack] Target reached. Stopping.`);
      break;
    }
    if (loop || target > 0) {
      await new Promise((r) => setTimeout(r, sleepSec * 1000));
    }
  }

  console.log(`[Stack] Done. ${round} round(s). Seeded ${totalSeeded}, unanimous-tagged ${totalTagged}.`);
  process.exit(0);
}

main().catch((err) => {
  console.error("[Stack] Fatal:", err);
  process.exit(1);
});
