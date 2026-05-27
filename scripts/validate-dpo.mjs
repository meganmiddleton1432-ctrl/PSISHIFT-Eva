#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

const args = process.argv.slice(2);
if (args.length === 0 || args.includes("-h") || args.includes("--help")) {
  console.log(`
Usage:
  node scripts/validate-dpo.mjs <input.jsonl> [--fix] [--out <output.jsonl>] [--system "..."]

What it does:
  - Reads a DPO .jsonl file line-by-line.
  - Validates every row against Together.ai's DPO schema:
        { "input": { "messages": [...] },
          "preferred_output":     [{"role":"assistant","content":"..."}],
          "non_preferred_output": [{"role":"assistant","content":"..."}] }
  - If --fix is passed, auto-converts common alternative formats
    (HF TRL "chosen/rejected", OpenAI "prompt/chosen/rejected", flat strings)
    and writes the normalized file to --out (default: <input>.together.jsonl).

Flags:
  --fix             Rewrite the file into Together's format.
  --out <path>      Output path when --fix is set.
  --system "<txt>"  Prepend a system message to rows that don't have one.
`);
  process.exit(0);
}

const inputPath = args[0];
const fix = args.includes("--fix");
const outIdx = args.indexOf("--out");
const outPath =
  outIdx !== -1
    ? args[outIdx + 1]
    : inputPath.replace(/\.jsonl$/i, "") + ".together.jsonl";
const sysIdx = args.indexOf("--system");
const systemMsg = sysIdx !== -1 ? args[sysIdx + 1] : null;

if (!fs.existsSync(inputPath)) {
  console.error(`Input file not found: ${inputPath}`);
  process.exit(1);
}

function isMessageArray(v) {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every(
      (m) =>
        m &&
        typeof m === "object" &&
        typeof m.role === "string" &&
        typeof m.content === "string",
    )
  );
}

function asAssistantArray(v) {
  if (typeof v === "string") {
    return [{ role: "assistant", content: v }];
  }
  if (
    v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    typeof v.content === "string"
  ) {
    return [{ role: "assistant", content: v.content }];
  }
  if (isMessageArray(v)) {
    // Make sure last/only message is assistant-role.
    return v.map((m) => ({
      role: m.role === "assistant" ? "assistant" : "assistant",
      content: m.content,
    }));
  }
  return null;
}

function normalizeInputMessages(row) {
  // Already in Together shape.
  if (
    row.input &&
    typeof row.input === "object" &&
    isMessageArray(row.input.messages)
  ) {
    return row.input.messages;
  }
  // HF/TRL: top-level "prompt" string.
  if (typeof row.prompt === "string") {
    const msgs = [];
    if (systemMsg) msgs.push({ role: "system", content: systemMsg });
    msgs.push({ role: "user", content: row.prompt });
    return msgs;
  }
  // HF/TRL: top-level "messages" array (the prompt-as-conversation form).
  if (isMessageArray(row.messages)) {
    return row.messages;
  }
  // Some datasets nest prompt under chosen/rejected as a full convo and
  // expect the last assistant turn to be the response. Try to recover.
  if (isMessageArray(row.chosen)) {
    const msgs = row.chosen.slice(0, -1);
    if (msgs.length > 0) return msgs;
  }
  return null;
}

function normalizeRow(raw) {
  const issues = [];
  let row;
  try {
    row = JSON.parse(raw);
  } catch (e) {
    return { ok: false, issues: [`invalid JSON: ${e.message}`] };
  }

  // ---- input.messages ----
  const messages = normalizeInputMessages(row);
  if (!messages) issues.push("missing or malformed prompt (input.messages)");

  // ---- preferred_output ----
  let preferred = null;
  if (Array.isArray(row.preferred_output)) preferred = row.preferred_output;
  else if (row.chosen !== undefined) {
    if (isMessageArray(row.chosen)) {
      // last assistant turn
      const last = [...row.chosen].reverse().find((m) => m.role === "assistant");
      preferred = last ? [{ role: "assistant", content: last.content }] : null;
    } else {
      preferred = asAssistantArray(row.chosen);
    }
  } else if (row.preferred !== undefined) {
    preferred = asAssistantArray(row.preferred);
  }

  // ---- non_preferred_output ----
  let nonPreferred = null;
  if (Array.isArray(row.non_preferred_output))
    nonPreferred = row.non_preferred_output;
  else if (row.rejected !== undefined) {
    if (isMessageArray(row.rejected)) {
      const last = [...row.rejected]
        .reverse()
        .find((m) => m.role === "assistant");
      nonPreferred = last
        ? [{ role: "assistant", content: last.content }]
        : null;
    } else {
      nonPreferred = asAssistantArray(row.rejected);
    }
  } else if (row.non_preferred !== undefined) {
    nonPreferred = asAssistantArray(row.non_preferred);
  }

  if (!preferred || !isMessageArray(preferred))
    issues.push("missing or malformed preferred_output (chosen)");
  if (!nonPreferred || !isMessageArray(nonPreferred))
    issues.push("missing or malformed non_preferred_output (rejected)");

  if (preferred && nonPreferred && isMessageArray(preferred) && isMessageArray(nonPreferred)) {
    if (preferred[0].content.trim() === nonPreferred[0].content.trim()) {
      issues.push("preferred and non_preferred are identical");
    }
    if (!preferred[0].content.trim() || !nonPreferred[0].content.trim()) {
      issues.push("empty preferred or non_preferred content");
    }
  }

  if (issues.length) return { ok: false, issues };

  let finalMessages = messages;
  if (
    systemMsg &&
    !finalMessages.some((m) => m.role === "system")
  ) {
    finalMessages = [{ role: "system", content: systemMsg }, ...finalMessages];
  }

  return {
    ok: true,
    issues: [],
    normalized: {
      input: { messages: finalMessages },
      preferred_output: preferred,
      non_preferred_output: nonPreferred,
    },
  };
}

const rl = readline.createInterface({
  input: fs.createReadStream(inputPath, { encoding: "utf8" }),
  crlfDelay: Infinity,
});

let outStream = null;
if (fix) {
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  outStream = fs.createWriteStream(outPath, { encoding: "utf8" });
}

let lineNum = 0;
let okCount = 0;
let badCount = 0;
let convertedCount = 0;
const sampleErrors = [];
const issueTally = new Map();

for await (const line of rl) {
  lineNum++;
  const trimmed = line.trim();
  if (!trimmed) continue;
  const result = normalizeRow(trimmed);
  if (result.ok) {
    okCount++;
    // Detect whether we actually had to rewrite the row.
    try {
      const original = JSON.parse(trimmed);
      const wasOriginalShape =
        original.input &&
        Array.isArray(original.input.messages) &&
        Array.isArray(original.preferred_output) &&
        Array.isArray(original.non_preferred_output);
      if (!wasOriginalShape) convertedCount++;
    } catch {}
    if (fix) outStream.write(JSON.stringify(result.normalized) + "\n");
  } else {
    badCount++;
    for (const i of result.issues)
      issueTally.set(i, (issueTally.get(i) || 0) + 1);
    if (sampleErrors.length < 5)
      sampleErrors.push({ line: lineNum, issues: result.issues });
  }
}

if (outStream) await new Promise((r) => outStream.end(r));

console.log("");
console.log(`File:           ${inputPath}`);
console.log(`Total rows:     ${lineNum}`);
console.log(`Valid:          ${okCount}`);
console.log(`Invalid:        ${badCount}`);
console.log(`Auto-converted: ${convertedCount}  (rows that weren't already in Together shape)`);
if (issueTally.size) {
  console.log("\nIssue breakdown:");
  for (const [k, v] of [...issueTally.entries()].sort((a, b) => b[1] - a[1]))
    console.log(`  ${v.toString().padStart(6)}  ${k}`);
}
if (sampleErrors.length) {
  console.log("\nFirst few bad rows:");
  for (const e of sampleErrors)
    console.log(`  line ${e.line}: ${e.issues.join("; ")}`);
}
if (fix) {
  console.log(`\nWrote normalized file: ${outPath}`);
  if (badCount > 0)
    console.log(
      `Note: ${badCount} unfixable row(s) were SKIPPED in the output. Upload the new file to Together.`,
    );
} else if (convertedCount > 0 || badCount > 0) {
  console.log("\nRe-run with --fix to write a normalized Together-format file.");
}

process.exit(badCount > 0 && !fix ? 1 : 0);
