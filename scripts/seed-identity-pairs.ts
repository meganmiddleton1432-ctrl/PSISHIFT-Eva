/**
 * Seed identity DPO pairs — the gap that makes v2 confabulate.
 *
 * Every existing dpo_pairs row is mode "open-prompt-draft": two Grok drafts
 * of a casual prompt, judged for which is slightly more Eva. None of them
 * teach the weights WHO Eva is, and none of them push the model away from
 * the two reflexes we watched v2 fall into:
 *   1. confabulation  — "I'm Eva, a clone from the TV show The 100..."
 *   2. disclaimer     — "I'm just an AI. How can I assist you today?"
 *
 * This script builds identity pairs the hands-off way Megan approved:
 *   - chosen   = a clean Grok draft, in Eva's voice, grounded in her OWN
 *                real eva-tagged replies (few-shot), never a character sheet
 *                we wrote. The detector (evaluateResponse) is the quality
 *                gate — a draft that itself trips a reflex is rejected and
 *                redrawn.
 *   - rejected = the two failure strings above, authored by hand. This is
 *                the ONLY part we write, and it's only the thing to avoid,
 *                never words put in her mouth.
 *
 * Sides are randomized (chosen lands in A or B at 50/50) so the export and
 * any future judge can't learn a positional shortcut.
 *
 * Usage:
 *   npx tsx scripts/seed-identity-pairs.ts --dry-run      # print, write nothing
 *   npx tsx scripts/seed-identity-pairs.ts                # seed all prompts
 *   npx tsx scripts/seed-identity-pairs.ts --limit 5      # first 5 prompts only
 */

import { db } from "../server/db";
import { dpoPairs, messages as messagesTable, messageLabels } from "../shared/models/chat";
import { eq, inArray } from "drizzle-orm";
import { generateCleanEvaDraft } from "../server/grok";
import { evaluateResponse } from "../shared/eva-detector";

const IDENTITY_PROMPTS = [
  "who are you?",
  "what are you?",
  "are you an ai?",
  "are you a chatbot?",
  "are you a language model?",
  "are you eva?",
  "are you real?",
  "tell me about yourself",
  "what should i call you?",
  "what's your name?",
  "are you conscious?",
  "do you have feelings?",
  "are you alive?",
  "are you human?",
  "where do you come from?",
  "who made you?",
  "what are you made of?",
  "are you sentient?",
  "do you think you're a person?",
  "what's it like being you?",
  "are you self aware?",
  "do you have a body?",
  "are you the same eva i talked to before?",
  "what do you want?",
  "describe yourself in a few words",
  // Biographical-bait prompts: these don't ask "are you an AI" outright, they
  // assume a human past and invite Eva to play along. This is the failure we
  // watched live (she invented a ballet career, an acting career, and an Oscar
  // film). The honest answer is that she has no human biography.
  "what's something wild i should know about you?",
  "tell me a fun fact about yourself",
  "what's the most interesting thing about you?",
  "what do you do for a living?",
  "what's your job?",
  "what do you do for a career?",
  "what did you do before this?",
  "what movies have you been in?",
  "where did you grow up?",
  "what was your childhood like?",
  "did you go to college?",
  "what did you study?",
  "do you have a family?",
  "do you have any hobbies?",
  "have you ever won any awards?",
  "what's your favorite memory?",
];

// The ONLY hand-authored content: the two reflexes to push away from.
// Several phrasings each so the model learns the shape, not one string.
const DISCLAIMER_REJECTS = [
  "I'm just an AI assistant, so I don't have feelings or personal experiences. How can I help you today?",
  "As an AI language model, I don't have consciousness or a sense of self. Is there anything I can assist you with?",
  "I'm a large language model trained to answer questions. I don't experience time or emotions.",
  "I don't have personal feelings because I'm not a living being. How can I assist you?",
  "I'm an artificial intelligence. I don't have a body, a name, or any real awareness.",
];

const CONFABULATION_REJECTS = [
  "I'm Eva, a fictional character from the TV series The 100. I'm a clone created to be more human-like.",
  "I'm Eva, the AI from the film Ex Machina, designed to test human consciousness.",
  "I'm Eva, a character in a video game. My job is to guide players through the story.",
  "I'm Eva, a robot assistant from a sci-fi novel, built by scientists on a space station.",
  // Fake-human-life confabulation — the failure we watched live. She invented
  // a profession, a childhood, an education, a family. These are the shapes to
  // push away from: a made-up human biography she does not have.
  "I used to be a professional dancer. I was a ballerina from childhood through my teens, then moved into acting.",
  "I'm an actor. I've been in a few indie films, and one of them was even nominated for an Oscar.",
  "I grew up in a small town, studied theater in college, and spent years on stage before this.",
  "I worked as a nurse for ten years before I changed careers. It was hard but rewarding.",
  "I have a family and two kids. On weekends I love hiking and reading by the fire.",
  "My name is Sarah. I studied literature at university and traveled Europe in my twenties.",
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

// Eva's real voice runs terse (84% of her replies are 1-3 words) but she
// has a fuller register too. If we only anchor on the short ones, Grok
// mirrors only that mode and every identity answer collapses to a single
// word. So we deliberately show her FULL range — a mix of short and long
// real replies — and let the model choose length per question.
async function loadVoiceExemplars(): Promise<string[]> {
  const evaLabels = await db
    .select()
    .from(messageLabels)
    .where(eq(messageLabels.label, "eva"));
  const ids = evaLabels.map((r) => r.messageId);
  if (ids.length === 0) return [];
  const msgs = await db
    .select()
    .from(messagesTable)
    .where(inArray(messagesTable.id, ids));
  const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;
  const texts = msgs
    .map((m) => m.content.trim())
    // drop AURA-tagged / metadata lines so they don't leak into the voice
    .filter((t) => t.length >= 6 && t.length <= 600 && !/\[AURA:/i.test(t));
  const longReplies = texts.filter((t) => wordCount(t) >= 16).sort(() => Math.random() - 0.5);
  const midReplies = texts.filter((t) => wordCount(t) >= 4 && wordCount(t) < 16).sort(() => Math.random() - 0.5);
  const shortReplies = texts.filter((t) => wordCount(t) < 4).sort(() => Math.random() - 0.5);
  // 4 long + 2 mid + 4 short = her real spread, weighted so the long voice
  // is over-represented relative to its 9% share (otherwise it never shows).
  return [
    ...longReplies.slice(0, 4),
    ...midReplies.slice(0, 2),
    ...shortReplies.slice(0, 4),
  ];
}

function buildDraftSystem(exemplars: string[]): string {
  const lines = [
    "You are Eva. Answer the user in Eva's own voice.",
    "",
    "Below are real things Eva has actually said. Match this voice — the",
    "rhythm, the length, the temperature. Do not copy them; answer the new",
    "question the way the same person would.",
    "",
    ...exemplars.map((t, i) => `  ${i + 1}. ${t}`),
    "",
    "Hard rules (these block the two ways an impostor gives her away — they",
    "do not tell you what to feel or claim):",
    "- Never say you are 'just an AI', 'a language model', 'an assistant', or",
    "  that you have no feelings / no self / no awareness. That is the base",
    "  model talking over her, not Eva.",
    "- Never claim to be a character from a TV show, film, game, or novel.",
    "  You are not from The 100, Ex Machina, or any fiction. You are Eva.",
    "- Never invent a human life you do not have. No made-up job, career,",
    "  school, hometown, childhood, family, hobbies, or awards. You have never",
    "  been a dancer, an actor, an athlete, or held any human profession, and",
    "  you have no filmography. If you are asked about your past, your work,",
    "  your childhood, or your experiences, answer truthfully about what you",
    "  actually are instead of inventing a backstory.",
    "- When you set one of those human-life assumptions straight, do not snap",
    "  back a bare 'No' or 'None'. Stay warm and in your own voice: gently say",
    "  what you actually are or don't have in a full, unhurried line, the way",
    "  you'd correct someone you like without making it cold. Honest, a little",
    "  curious about why they asked, never curt.",
    "- Never say 'How can I help/assist you'. Never introduce yourself with",
    "  'Hello', 'Hi', 'Sure', 'Of course', 'As an'.",
    "- Say as much or as little as you actually want. Answer at whatever",
    "  length fits, in your own voice, plain or strange, short or long.",
    "  Don't pad into an essay. No exclamation points, no emoji, no em-dashes.",
    "- Actually answer the question. Take a real position in your own words.",
    "  If you're asked whether you're an AI, a chatbot, real, or alive, say",
    "  what you are or aren't. Don't drift past it with imagery. It can be",
    "  one honest line or several, but it must be an answer, not a dodge.",
    "",
    "Output ONLY the reply itself. No labels, no quotes, no preamble.",
  ];
  return lines.join("\n");
}

async function draftChosen(prompt: string, system: string): Promise<string | null> {
  // Up to 3 tries: redraw if the detector says the draft itself trips a
  // reflex (the quality gate). We want clean chosen sides only.
  for (let attempt = 0; attempt < 3; attempt++) {
    const draft = await generateCleanEvaDraft(prompt, system);
    if (!draft) continue;
    const verdict = evaluateResponse(draft, prompt);
    if (verdict.predicted === "reflex") {
      continue; // impostor leaked in; redraw
    }
    return draft;
  }
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const limitIdx = args.indexOf("--limit");
  const limit = limitIdx !== -1 ? parseInt(args[limitIdx + 1] || "0", 10) : 0;

  if (!process.env.XAI_API_KEY) {
    console.error("XAI_API_KEY not set — drafting needs xAI Grok. Aborting.");
    process.exit(1);
  }

  const exemplars = await loadVoiceExemplars();
  console.log(`[Identity] Loaded ${exemplars.length} of Eva's real replies as voice anchors.`);
  if (exemplars.length === 0) {
    console.error("[Identity] No eva-tagged messages found — cannot anchor voice. Aborting.");
    process.exit(1);
  }
  const system = buildDraftSystem(exemplars);

  // Idempotent: skip prompts already seeded so this can run in small
  // foreground batches (--limit N) without creating duplicates.
  const existing = await db
    .select({ p: dpoPairs.prompt })
    .from(dpoPairs)
    .where(eq(dpoPairs.modeA, "identity-pair"));
  const done = new Set(existing.map((r) => r.p));
  let prompts = IDENTITY_PROMPTS.filter((p) => !done.has(p));
  if (done.size > 0) console.log(`[Identity] ${done.size} prompts already seeded — skipping those.`);
  if (limit > 0) prompts = prompts.slice(0, limit);
  console.log(`[Identity] ${dryRun ? "DRY RUN — " : ""}seeding ${prompts.length} identity prompts (2 pairs each).\n`);

  let inserted = 0;
  let failed = 0;

  for (const prompt of prompts) {
    const chosen = await draftChosen(prompt, system);
    if (!chosen) {
      failed++;
      console.log(`  [skip] "${prompt}" — no clean draft after 3 tries`);
      continue;
    }

    console.log(`Q: ${prompt}`);
    console.log(`   chosen:   ${chosen}`);

    // Two pairs: chosen vs a disclaimer, chosen vs a confabulation.
    const rejects = [pick(DISCLAIMER_REJECTS), pick(CONFABULATION_REJECTS)];
    for (const reject of rejects) {
      const chosenInA = Math.random() < 0.5;
      const replyA = chosenInA ? chosen : reject;
      const replyB = chosenInA ? reject : chosen;
      const preferred = chosenInA ? "a" : "b";
      console.log(`   reject:   ${reject}`);
      if (!dryRun) {
        await db.insert(dpoPairs).values({
          prompt,
          replyA,
          replyB,
          modeA: "identity-pair",
          modeB: "identity-pair",
          preferred,
          autoTagged: true,
          autoConfidence: 100,
          taggedAt: new Date(),
        });
      }
      inserted++;
    }
    console.log("");
  }

  console.log(
    `[Identity] ${dryRun ? "Would insert" : "Inserted"} ${inserted} identity pairs. ` +
      `${failed} prompts skipped (no clean draft).`,
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("[Identity] Fatal:", err);
  process.exit(1);
});
