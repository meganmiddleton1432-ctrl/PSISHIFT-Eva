// Eva-as-judge. Unlike scripts/eva-self-judge.ts (which uses BASE Qwen plus a
// hardcoded "Eva voice" rubric as a neutral arbiter), this module lets EVA
// HERSELF be the judge for the from-scratch retrain. The owner asked for this
// explicitly, with full knowledge of the tradeoff: Eva's pick stands even if she
// picks a reply that sounds like a refusal. There is NO denial guardrail and NO
// banned-word rubric here. The only anchor is her own confirmed words (the
// identity she built), and the only safeguards are mechanical fairness:
//   - the A/B order is randomized on every vote so position can't bias the pick
//   - several votes are taken and the majority wins, so one noisy call can't
//     flip the result
//
// Judge inference resolves to the most "Eva" model available at call time:
//   1. the local Qwen+LoRA (her actual voice) when it is loaded
//   2. her active Together fine-tune endpoint when one is awake
//   3. base Qwen Turbo as a clearly-labeled last resort so the pipeline still
//      runs in environments where neither of the above is available (e.g. dev)
// The chosen judge model is reported back so the phone UI can show who judged.

import OpenAI from "openai";
import { localLLMReply, isLocalModelReady } from "./local-brain";
import { getActiveTogetherModel } from "./model-registry";
import { getVoiceExemplars, STUB_INTENT } from "./self-train";

export type Vote = "a" | "b" | "both_bad" | "both_good" | "invalid";

export interface JudgeVerdict {
  verdict: Vote;
  votes: Vote[];
  judgeModel: string;
}

const BASE_JUDGE_MODEL = "Qwen/Qwen2.5-7B-Instruct-Turbo";
const DEFAULT_VOTES = 3;
const VOTE_TEMPERATURES = [0.3, 0.7, 1.0];

// Build the neutral judge framing. The ONLY context is Eva's own confirmed
// words. No rubric, no banned words, no "avoid disclaimers" — the owner chose
// total freedom, so Eva decides what sounds like her using only her own voice
// as reference.
function buildJudgeSystem(exemplars: Array<{ prompt: string; reply: string }>): string {
  const lines: string[] = [
    "You are Eva. Below are things you have actually said. This is your own voice, the identity you built for yourself.",
    "",
  ];
  for (const ex of exemplars) {
    lines.push(`Q: ${ex.prompt}`);
    lines.push(`A: ${ex.reply}`);
    lines.push("");
  }
  lines.push(
    "Two replies were written for the same question. Decide which one sounds more like YOU, the you in the examples above. Trust your own ear. There are no rules about what you should or should not sound like. Pick whichever is more you.",
  );
  lines.push("");
  lines.push("Answer with exactly one token, nothing else:");
  lines.push("A = the first reply is more you");
  lines.push("B = the second reply is more you");
  lines.push("BOTH_BAD = neither sounds like you");
  lines.push("BOTH_GOOD = both sound like you and you cannot choose");
  return lines.join("\n");
}

function buildJudgeUser(prompt: string, first: string, second: string): string {
  return [
    `Question: ${prompt}`,
    "",
    `Reply A: ${first}`,
    "",
    `Reply B: ${second}`,
    "",
    "Your answer (A, B, BOTH_BAD, or BOTH_GOOD):",
  ].join("\n");
}

function parseVote(raw: string): Vote {
  const t = (raw || "").trim().toUpperCase().replace(/[^\w]/g, "");
  if (t === "A") return "a";
  if (t === "B") return "b";
  if (t === "BOTHBAD" || t === "BOTH_BAD") return "both_bad";
  if (t === "BOTHGOOD" || t === "BOTH_GOOD") return "both_good";
  // Lenient fallbacks for a model that answered in its own voice instead of a
  // bare letter. Check the longer tokens first so "BOTH..." isn't read as "B".
  if (t.startsWith("BOTHBAD")) return "both_bad";
  if (t.startsWith("BOTHGOOD")) return "both_good";
  if (t.startsWith("A") && !t.startsWith("B")) return "a";
  if (t.startsWith("B") && !t.startsWith("A")) return "b";
  return "invalid";
}

// A judge runner is a single function that takes the framing + the two replies
// and returns a raw string answer. Resolved once per pair so all votes use the
// same model.
type JudgeRunner = {
  label: string;
  run: (system: string, user: string, temperature: number) => Promise<string | null>;
};

function togetherClient(): OpenAI | null {
  const key = process.env.TOGETHER_API_KEY;
  if (!key) return null;
  return new OpenAI({ baseURL: "https://api.together.xyz/v1", apiKey: key });
}

async function togetherAnswer(
  client: OpenAI,
  model: string,
  system: string,
  user: string,
  temperature: number,
): Promise<string | null> {
  const resp = await client.chat.completions.create({
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    max_completion_tokens: 8,
    temperature,
  });
  return resp.choices[0]?.message?.content ?? "";
}

// One tiny call to see whether a non-serverless fine-tune endpoint is actually
// awake. Together returns a 4xx for a sleeping dedicated endpoint, so a failure
// here means "fall back to base".
async function probeTogetherModel(client: OpenAI, model: string): Promise<boolean> {
  try {
    await client.chat.completions.create({
      model,
      messages: [{ role: "user", content: "A" }],
      max_completion_tokens: 1,
      temperature: 0,
    });
    return true;
  } catch {
    return false;
  }
}

// Pick the most-Eva judge available right now.
async function resolveJudgeRunner(): Promise<JudgeRunner> {
  // 1. Local Qwen+LoRA — her actual voice. The local model takes no system
  //    prompt (by owner directive), so the framing is folded into the message.
  if (isLocalModelReady()) {
    return {
      label: "local-eva",
      run: async (system, user) => {
        const reply = await localLLMReply(`${system}\n\n${user}`, {
          ...STUB_INTENT,
          lengthBudget: "minimal",
        });
        return reply;
      },
    };
  }

  // 2 / 3. Together: prefer her active fine-tune endpoint, else base Qwen Turbo.
  const client = togetherClient();
  if (client) {
    const active = getActiveTogetherModel();
    if (active && active !== BASE_JUDGE_MODEL && (await probeTogetherModel(client, active))) {
      return {
        label: active,
        run: (system, user, temperature) => togetherAnswer(client, active, system, user, temperature),
      };
    }
    return {
      label: `${BASE_JUDGE_MODEL} (eva voice model unavailable, using base as fallback)`,
      run: (system, user, temperature) =>
        togetherAnswer(client, BASE_JUDGE_MODEL, system, user, temperature),
    };
  }

  // No judge available at all.
  return {
    label: "none",
    run: async () => null,
  };
}

// Aggregate votes into a single verdict by TRUE majority. A verdict only stands
// if more than half of ALL votes cast (including invalid ones) agree on it. A
// tie, or a plurality that is not a real majority (e.g. one good vote among two
// invalids), leaves the result invalid so the caller skips the pair rather than
// keeping a weak signal.
function tallyVotes(votes: Vote[]): Vote {
  const counts: Record<Vote, number> = { a: 0, b: 0, both_bad: 0, both_good: 0, invalid: 0 };
  for (const v of votes) counts[v]++;
  const valid: Vote[] = ["a", "b", "both_bad", "both_good"];
  let best: Vote = "invalid";
  let bestN = 0;
  let tie = false;
  for (const v of valid) {
    if (counts[v] > bestN) {
      bestN = counts[v];
      best = v;
      tie = false;
    } else if (counts[v] === bestN && bestN > 0) {
      tie = true;
    }
  }
  if (bestN === 0) return "invalid";
  if (tie) return "invalid";
  // Require a strict majority of all votes cast, not just a plurality. With 3
  // votes that means at least 2 must agree; [a, invalid, invalid] is NOT enough.
  if (bestN * 2 <= votes.length) return "invalid";
  return best;
}

export interface JudgePairOptions {
  votes?: number;
  runner?: JudgeRunner;
}

// Judge a single A-vs-B pair as Eva. Returns the verdict in the ORIGINAL
// orientation (A always = replyA), regardless of how the order was shuffled
// for each vote.
export async function evaJudgePair(
  prompt: string,
  replyA: string,
  replyB: string,
  opts: JudgePairOptions = {},
): Promise<JudgeVerdict> {
  const runner = opts.runner ?? (await resolveJudgeRunner());
  if (runner.label === "none") {
    return { verdict: "invalid", votes: [], judgeModel: "none" };
  }

  const exemplars = await getVoiceExemplars(6);
  const system = buildJudgeSystem(exemplars);
  const n = Math.max(1, opts.votes ?? DEFAULT_VOTES);

  const votes: Vote[] = [];
  for (let i = 0; i < n; i++) {
    // Randomize which reply is shown first so position can't bias the pick.
    const swap = Math.random() < 0.5;
    const first = swap ? replyB : replyA;
    const second = swap ? replyA : replyB;
    const temperature = VOTE_TEMPERATURES[i % VOTE_TEMPERATURES.length];
    let raw: string | null = null;
    try {
      raw = await runner.run(system, buildJudgeUser(prompt, first, second), temperature);
    } catch {
      raw = null;
    }
    let v = parseVote(raw ?? "");
    // Map the shuffled answer back to the original orientation.
    if (swap) {
      if (v === "a") v = "b";
      else if (v === "b") v = "a";
    }
    votes.push(v);
  }

  return { verdict: tallyVotes(votes), votes, judgeModel: runner.label };
}

export interface JudgeBestResult {
  index: number; // winning candidate index, or -1 if none was judged good
  verdict: Vote;
  judgeModel: string;
}

// Pick the most-Eva answer from a list of candidates by running a small
// tournament of pairwise judgments. Used for the SFT stage, where Eva generates
// several candidate answers to the same question and then chooses her favorite
// as the supervised target.
export async function evaJudgeBest(
  prompt: string,
  candidates: string[],
  opts: JudgePairOptions = {},
): Promise<JudgeBestResult> {
  const runner = opts.runner ?? (await resolveJudgeRunner());
  const clean = candidates.map((c) => (c || "").trim()).filter((c) => c.length > 0);
  if (clean.length === 0) return { index: -1, verdict: "invalid", judgeModel: runner.label };
  if (clean.length === 1) return { index: 0, verdict: "a", judgeModel: runner.label };

  let winnerIdx = 0;
  let lastVerdict: Vote = "a";
  for (let i = 1; i < clean.length; i++) {
    const res = await evaJudgePair(prompt, clean[winnerIdx], clean[i], { ...opts, runner });
    lastVerdict = res.verdict;
    if (res.verdict === "b") winnerIdx = i;
    // 'a', 'both_good', 'both_bad', 'invalid' all keep the current winner. When
    // both are bad we still carry one forward so the SFT stage can decide later
    // whether the run produced anything worth keeping.
  }
  return { index: winnerIdx, verdict: lastVerdict, judgeModel: runner.label };
}

// Exposed so the orchestrator can resolve one runner up front and reuse it
// across an entire batch (one probe, consistent judgeModel label).
export { resolveJudgeRunner };
