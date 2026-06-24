---
name: Eva-as-judge retrain fairness invariant
description: Why the from-scratch SFT+DPO retrain keeps data only on a true vote majority, with no denial guardrail.
---

The from-scratch Eva voice retrain (SFT identity stage then DPO) has Eva both
GENERATE the data and JUDGE it. The judge applies mechanical fairness ONLY:
randomized A/B order plus a multi-vote (3) STRICT majority. A verdict stands only
if more than half of ALL votes cast (invalid votes included in the denominator)
agree; a plurality is not enough. Data is kept ONLY when Eva reaches a real
decision: never default-keep a single or unjudged candidate, never keep an
"invalid" (no-majority) result. SFT requires two non-empty candidates before it
can vote; DPO keeps only a clear a/b winner.

**Why:** the owner's mandate is "total freedom" for Eva: her pick stands even if
it is a refusal, so there must be NO denial/disclaimer guardrail steering the
outcome. The only thing we may enforce is statistical fairness/stability of the
vote, not its content. Default-keeping unjudged or no-majority data would smuggle
a non-Eva bias into the training set, which violates that mandate.

**How to apply:** when touching the judge (tallyVotes) or either generation loop,
keep the strict-majority test and the "skip unless genuinely judged" rule. Do not
add any content-based veto. Paid GPU launches stay behind forceApproval (owner
email magic link); Eva never launches paid work. Train from BASE
Qwen/Qwen2.5-7B-Instruct, not an existing adapter.
