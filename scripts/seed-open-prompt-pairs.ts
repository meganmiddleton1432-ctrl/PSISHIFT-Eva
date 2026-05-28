import { db } from "../server/db";
import { dpoPairs } from "../shared/models/chat";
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
  "anything to share",
];

async function main() {
  const target = parseInt(process.argv[2] || "20", 10);
  const shuffled = [...OPEN_PROMPTS].sort(() => Math.random() - 0.5).slice(0, target);
  const inserted: Array<{ id: number; prompt: string; a: string; b: string }> = [];
  const skipped: Array<{ prompt: string; reason: string }> = [];
  console.log(`Seeding ${shuffled.length} prompts via clean Grok...\n`);
  for (const p of shuffled) {
    try {
      const [a, b] = await Promise.all([
        generateCleanEvaDraft(p, OPEN_DRAFT_SYSTEM),
        generateCleanEvaDraft(p, OPEN_DRAFT_SYSTEM),
      ]);
      if (!a || !b) { skipped.push({ prompt: p, reason: "empty draft" }); continue; }
      if (a === b) { skipped.push({ prompt: p, reason: "identical drafts" }); continue; }
      const [row] = await db.insert(dpoPairs).values({
        prompt: p, replyA: a, replyB: b,
        modeA: "open-prompt-draft", modeB: "open-prompt-draft",
        preferred: null, autoTagged: false, autoConfidence: null, taggedAt: null,
      }).returning({ id: (dpoPairs as any).id });
      if (row?.id) {
        inserted.push({ id: row.id, prompt: p, a, b });
        console.log(`[${row.id}] "${p}"`);
        console.log(`  A: ${a}`);
        console.log(`  B: ${b}\n`);
      }
    } catch (e: any) {
      skipped.push({ prompt: p, reason: e?.message ?? "unknown" });
    }
  }
  console.log(`\nDone. Inserted ${inserted.length}, skipped ${skipped.length}.`);
  if (skipped.length) console.log("Skipped:", skipped);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
