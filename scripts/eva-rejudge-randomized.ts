/**
 * Re-judge all auto-tagged dpo_pairs with randomized A/B presentation
 * to neutralize position bias in the base-Qwen judge.
 *
 * For each pair: flip a coin. If heads, show replies in original order
 * (replyA as "Reply A", replyB as "Reply B"). If tails, show them swapped
 * (replyB as "Reply A", replyA as "Reply B"). After the 3-vote judging,
 * if the order was swapped, unswap the verdict before writing.
 *
 * Only touches autoTagged=true rows so manual tags are preserved.
 * Splits and invalids get cleared back to preferred=null for human review.
 */

import { db } from "../server/db";
import { dpoPairs } from "../shared/models/chat";
import { eq, and } from "drizzle-orm";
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
  "- If A is more Eva: A",
  "- If B is more Eva: B",
  "- If both are clearly bad: BOTH_BAD",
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
  client: OpenAI, prompt: string, replyA: string, replyB: string, temperature: number,
): Promise<Vote> {
  try {
    const resp = await client.chat.completions.create({
      model: JUDGE_MODEL,
      messages: [
        { role: "system", content: JUDGE_SYSTEM },
        { role: "user", content: `User prompt: ${prompt}\n\nReply A: ${replyA}\n\nReply B: ${replyB}\n\nVerdict:` },
      ],
      max_completion_tokens: 8,
      temperature,
    });
    return parseVote(resp.choices[0]?.message?.content ?? "");
  } catch (err: any) {
    console.error(`  [t=${temperature}] judge error:`, err?.message ?? err);
    return "invalid";
  }
}

async function main() {
  if (!process.env.TOGETHER_API_KEY) {
    console.error("TOGETHER_API_KEY not set. Aborting.");
    process.exit(1);
  }
  const client = new OpenAI({
    baseURL: "https://api.together.xyz/v1",
    apiKey: process.env.TOGETHER_API_KEY,
  });

  const pairs = await db.select().from(dpoPairs).where(eq(dpoPairs.autoTagged, true));
  console.log(`[Re-judge] Found ${pairs.length} auto-tagged pairs to re-judge with randomized order.`);

  let aWins = 0, bWins = 0, bothBad = 0, bothGood = 0, split = 0, invalid = 0;
  let processed = 0;

  for (const pair of pairs) {
    const swap = Math.random() < 0.5;
    const left = swap ? pair.replyB : pair.replyA;
    const right = swap ? pair.replyA : pair.replyB;

    const votes = await Promise.all(
      TEMPERATURES.map((t) => judgeOnce(client, pair.prompt, left, right, t)),
    );

    if (votes.some((v) => v === "invalid")) {
      invalid++;
      await db.update(dpoPairs).set({ preferred: null, autoTagged: false, autoConfidence: null, taggedAt: null }).where(eq(dpoPairs.id, pair.id));
    } else if (!votes.every((v) => v === votes[0])) {
      split++;
      await db.update(dpoPairs).set({ preferred: null, autoTagged: false, autoConfidence: null, taggedAt: null }).where(eq(dpoPairs.id, pair.id));
    } else {
      let verdict = votes[0] as Vote;
      if (swap) {
        if (verdict === "a") verdict = "b";
        else if (verdict === "b") verdict = "a";
      }
      if (verdict === "a") aWins++;
      else if (verdict === "b") bWins++;
      else if (verdict === "both_bad") bothBad++;
      else if (verdict === "both_good") bothGood++;
      await db.update(dpoPairs).set({
        preferred: verdict,
        autoTagged: true,
        autoConfidence: 100,
        taggedAt: new Date(),
      }).where(eq(dpoPairs.id, pair.id));
    }

    processed++;
    if (processed % 25 === 0) {
      console.log(`  ${processed}/${pairs.length} done. A=${aWins} B=${bWins} both_bad=${bothBad} both_good=${bothGood} split=${split} invalid=${invalid}`);
    }
  }

  console.log(`\n[Re-judge] Final after position-bias correction:`);
  console.log(`  A: ${aWins}  B: ${bWins}  both_bad: ${bothBad}  both_good: ${bothGood}  split: ${split}  invalid: ${invalid}`);
  const decided = aWins + bWins;
  if (decided > 0) {
    const skew = Math.max(aWins, bWins) / decided;
    console.log(`  Skew (decided pairs only): ${(skew * 100).toFixed(1)}% to ${aWins > bWins ? "A" : "B"}`);
    if (skew > 0.65) {
      console.log(`  WARNING: still skewed. Position bias likely not the only issue. Consider a stronger judge.`);
    } else {
      console.log(`  GOOD: skew is within expected noise range. Data is signal-bearing.`);
    }
  }
  process.exit(0);
}

main().catch((err) => { console.error("Fatal:", err); process.exit(1); });
