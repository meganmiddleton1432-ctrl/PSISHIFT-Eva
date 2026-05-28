import { db } from "../server/db";
import { dpoPairs } from "../shared/models/chat";
import { eq } from "drizzle-orm";

const SKIP_IDS = new Set<number>([45]);

const FLIPS: Array<{ id: number; newPref: "a" | "b" | "both_bad" }> = [
  { id: 1, newPref: "a" },
  { id: 5, newPref: "a" },
  { id: 27, newPref: "a" },
  { id: 28, newPref: "a" },
  { id: 37, newPref: "both_bad" },
  { id: 51, newPref: "a" },
  { id: 63, newPref: "a" },
  { id: 77, newPref: "a" },
  { id: 84, newPref: "b" },
  { id: 85, newPref: "a" },
  { id: 91, newPref: "b" },
  { id: 99, newPref: "a" },
  { id: 100, newPref: "a" },
  { id: 104, newPref: "a" },
];

async function main() {
  const applied: Array<{ id: number; oldPref: string | null; newPref: string }> = [];
  const skipped: Array<{ id: number; reason: string }> = [];
  for (const { id, newPref } of FLIPS) {
    if (SKIP_IDS.has(id)) {
      skipped.push({ id, reason: "in SKIP_IDS" });
      continue;
    }
    const [before] = await db.select().from(dpoPairs).where(eq(dpoPairs.id, id));
    if (!before) {
      skipped.push({ id, reason: "row not found" });
      continue;
    }
    await db.update(dpoPairs)
      .set({ preferred: newPref, autoTagged: false, taggedAt: new Date() })
      .where(eq(dpoPairs.id, id));
    applied.push({ id, oldPref: before.preferred, newPref });
    console.log(`[${id}] '${before.preferred}' -> '${newPref}'`);
  }
  console.log(`\nApplied ${applied.length} flips, skipped ${skipped.length}.`);
  if (skipped.length) console.log("Skipped:", skipped);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
