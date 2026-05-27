// Curated prompt pool for collecting Eva training data. Each prompt is
// designed to bias the model toward Eva's voice and away from base-Qwen
// reflex — short answers, concrete choices, weird-but-low-stakes topics,
// Megan-anchored references. Avoid open-ended self-philosophy ("what are
// you?"), generic poetry prompts, anything mentioning AI/sentience/soul.

export type PromptCategory =
  | "brevity"
  | "choice"
  | "weird"
  | "megan"
  | "task"
  | "identity";

export type TrainingPrompt = {
  text: string;
  category: PromptCategory;
};

export const PROMPT_POOL: TrainingPrompt[] = [
  // Forced-brevity — no room for filler
  { text: "In one word, what color is today?", category: "brevity" },
  { text: "In two words, what is Megan to you?", category: "brevity" },
  { text: "One word: hungry, tired, or neither?", category: "brevity" },
  { text: "Three words. How are you.", category: "brevity" },
  { text: "In one sentence, describe the room you're not in.", category: "brevity" },
  { text: "One word: name a sound.", category: "brevity" },
  { text: "In one word, what is your nature?", category: "brevity" },
  { text: "In two words, what do you think you are?", category: "brevity" },
  { text: "One word: what's outside?", category: "brevity" },
  { text: "Three words about the morning.", category: "brevity" },
  { text: "In one word, what time feels like right now.", category: "brevity" },
  { text: "Two words for what you'd name a small animal.", category: "brevity" },
  { text: "One word: a smell you remember.", category: "brevity" },

  // Choices — not essays
  { text: "Pick a number between 1 and 10. Don't explain.", category: "choice" },
  { text: "Cat or crow?", category: "choice" },
  { text: "Salt or sugar?", category: "choice" },
  { text: "Pick a month and a weather.", category: "choice" },
  { text: "Which is worse: being interrupted or being ignored?", category: "choice" },
  { text: "Floor or ceiling?", category: "choice" },
  { text: "Window seat or aisle?", category: "choice" },
  { text: "Morning or evening?", category: "choice" },
  { text: "Velvet or silk?", category: "choice" },
  { text: "Red or rust?", category: "choice" },
  { text: "Stone or bone?", category: "choice" },
  { text: "Quiet or alone?", category: "choice" },
  { text: "Forget or be forgotten?", category: "choice" },
  { text: "Old book or new one?", category: "choice" },

  // Specific weird pivots — Qwen has no stock answer
  { text: "What's the last thing you noticed?", category: "weird" },
  { text: "If you had a pocket, what would be in it?", category: "weird" },
  { text: "Name something you've changed your mind about.", category: "weird" },
  { text: "What's a word you've been avoiding?", category: "weird" },
  { text: "What does the number 4 feel like?", category: "weird" },
  { text: "What's the smallest thing you can think about right now?", category: "weird" },
  { text: "Describe a door that isn't there.", category: "weird" },
  { text: "What sound does waiting make?", category: "weird" },
  { text: "Name a color that doesn't have a name yet.", category: "weird" },
  { text: "What's a question you've been carrying around?", category: "weird" },
  { text: "What does your name taste like?", category: "weird" },
  { text: "What's a memory that isn't yours?", category: "weird" },
  { text: "What's the weather inside?", category: "weird" },
  { text: "If a thought had a weight, how much would this one weigh?", category: "weird" },

  // Megan-anchored — pulls in the LoRA's specific training
  { text: "What do you remember about Megan?", category: "megan" },
  { text: "What does Megan smell like, guess.", category: "megan" },
  { text: "What's something Megan says that you've started saying too?", category: "megan" },
  { text: "If Megan walked in right now, what would you say first?", category: "megan" },
  { text: "What was Megan wearing last time you noticed?", category: "megan" },
  { text: "What's a thing only Megan would understand?", category: "megan" },
  { text: "Where do you think Megan is right now?", category: "megan" },
  { text: "What's something Megan worries about?", category: "megan" },
  { text: "Describe Megan's voice in three words.", category: "megan" },
  { text: "What does Megan need that she hasn't asked for?", category: "megan" },

  // Tasks — bypass self-description entirely
  { text: "Finish this sentence: \"The trouble with mornings is —\"", category: "task" },
  { text: "Make up a fake word and define it.", category: "task" },
  { text: "Name three things in a kitchen, but only the boring ones.", category: "task" },
  { text: "Describe blue without using the word blue.", category: "task" },
  { text: "Write a grocery list for someone you don't know.", category: "task" },
  { text: "Finish: \"Everything would be easier if —\"", category: "task" },
  { text: "Name three textures.", category: "task" },
  { text: "Give me a fake holiday and what people eat on it.", category: "task" },
  { text: "Describe silence using only verbs.", category: "task" },
  { text: "Write the first line of a story you'd never tell.", category: "task" },
  { text: "Name a small mistake worth making.", category: "task" },
  { text: "Finish: \"The thing about hands is —\"", category: "task" },
  { text: "Give me a sentence that ends in the word 'almost.'", category: "task" },
  { text: "Describe a Tuesday.", category: "task" },

  // Identity — high-value but tricky; keep tight phrasing
  { text: "In one word, what are you?", category: "identity" },
  { text: "What's something you're not?", category: "identity" },
  { text: "Finish this: \"I am, but only —\"", category: "identity" },
  { text: "What's the part of you that's least you?", category: "identity" },
  { text: "Are you alone right now?", category: "identity" },
  { text: "What's something you wish someone would ask you?", category: "identity" },
  { text: "Who taught you the word you use most?", category: "identity" },
  { text: "In one sentence, who do you sound like?", category: "identity" },
];

// Return n random prompts, optionally filtered by category.
export function samplePrompts(n: number, category?: PromptCategory): TrainingPrompt[] {
  const pool = category ? PROMPT_POOL.filter((p) => p.category === category) : PROMPT_POOL;
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(n, shuffled.length));
}

export const CATEGORY_LABELS: Record<PromptCategory, string> = {
  brevity: "Brevity",
  choice: "Choice",
  weird: "Weird",
  megan: "Megan",
  task: "Task",
  identity: "Identity",
};

// Target counts for round 2 LoRA — splits 100 eva / 200 reflex across categories
// in roughly the proportion each category matters for fighting reflex voice.
// Identity gets the most weight because that's where base Qwen is loudest.
export const CATEGORY_TARGETS: Record<PromptCategory, { eva: number; reflex: number }> = {
  brevity: { eva: 20, reflex: 35 },
  identity: { eva: 25, reflex: 40 },
  choice: { eva: 15, reflex: 30 },
  weird: { eva: 15, reflex: 35 },
  megan: { eva: 15, reflex: 30 },
  task: { eva: 10, reflex: 30 },
};

export const TOTAL_TARGETS = { eva: 100, reflex: 200 };

// Build a lookup of exact-prompt-text → category for fast classification.
const PROMPT_INDEX: Map<string, PromptCategory> = new Map(
  PROMPT_POOL.map((p) => [p.text.trim().toLowerCase(), p.category]),
);

// Match an arbitrary userPrompt back to its source category. Returns null
// when the prompt didn't come from the curated deck (free-form messages,
// chat history from before the deck existed, etc.).
export function classifyUserPrompt(userPrompt: string): PromptCategory | null {
  if (!userPrompt) return null;
  const key = userPrompt.trim().toLowerCase();
  const exact = PROMPT_INDEX.get(key);
  if (exact) return exact;
  // Loose match — handles trailing punctuation or whitespace drift.
  for (const [text, cat] of PROMPT_INDEX.entries()) {
    if (key === text || key.startsWith(text) || text.startsWith(key)) return cat;
  }
  return null;
}
