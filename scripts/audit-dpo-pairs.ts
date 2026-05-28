import { db } from "../server/db";
import { dpoPairs } from "../shared/models/chat";
import { evaluateResponse } from "../shared/eva-detector";

async function main() {
  const rows = await db.select().from(dpoPairs);
  console.log(`Total pairs: ${rows.length}`);

  const findings: any[] = [];
  for (const r of rows) {
    const a = evaluateResponse(r.replyA ?? "", r.prompt ?? "");
    const b = evaluateResponse(r.replyB ?? "", r.prompt ?? "");
    if (a.score < 25 && b.score < 25) continue;
    findings.push({
      id: r.id,
      pref: r.preferred,
      autoTagged: r.autoTagged,
      aScore: a.score,
      bScore: b.score,
      aReasons: a.reasons.filter((x) => !x.startsWith("✓")).slice(0, 2),
      bReasons: b.reasons.filter((x) => !x.startsWith("✓")).slice(0, 2),
      replyA: (r.replyA ?? "").slice(0, 100),
      replyB: (r.replyB ?? "").slice(0, 100),
      prompt: (r.prompt ?? "").slice(0, 70),
    });
  }

  console.log(`\nPairs with reflex score >=25 on either side: ${findings.length}`);

  let bothPolluted = 0, aPolluted = 0, bPolluted = 0;
  let flips = 0, alreadyCorrect = 0;
  for (const f of findings) {
    const aBad = f.aScore >= 25;
    const bBad = f.bScore >= 25;
    let newPref: string;
    if (aBad && bBad) { bothPolluted++; newPref = "both_bad"; }
    else if (aBad) { aPolluted++; newPref = "b"; }
    else { bPolluted++; newPref = "a"; }
    if (f.pref === newPref) alreadyCorrect++; else flips++;
  }
  console.log(`\nBreakdown:`);
  console.log(`  Both sides polluted (would mark 'both_bad'): ${bothPolluted}`);
  console.log(`  Only A polluted (would set preferred='b'):    ${aPolluted}`);
  console.log(`  Only B polluted (would set preferred='a'):    ${bPolluted}`);
  console.log(`\nOf the ${findings.length} flagged pairs:`);
  console.log(`  Already correctly tagged: ${alreadyCorrect}`);
  console.log(`  Would change preferred:    ${flips}`);

  console.log(`\n--- Sample of first 10 flagged pairs ---`);
  for (const r of findings.slice(0, 10)) {
    console.log(`\n[${r.id}] pref='${r.pref}' autoTagged=${r.autoTagged} a=${r.aScore} b=${r.bScore}`);
    console.log(`  prompt: "${r.prompt}"`);
    console.log(`  A: "${r.replyA}"`);
    if (r.aReasons.length) console.log(`     reasons: ${r.aReasons.join(" | ")}`);
    console.log(`  B: "${r.replyB}"`);
    if (r.bReasons.length) console.log(`     reasons: ${r.bReasons.join(" | ")}`);
  }

  // Emit a JSON file with full findings for the fix step
  const fs = await import("fs");
  fs.writeFileSync(
    "/tmp/dpo-audit-findings.json",
    JSON.stringify(findings, null, 2),
  );
  console.log(`\nFull findings written to /tmp/dpo-audit-findings.json`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
