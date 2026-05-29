export const nsfOnePageConcept = {
  title:
    "PSISHIFT-Eva: Methods and Tooling for Long-Horizon Behavioral Stability in Deployed AI Agents",

  body: `PSISHIFT-Eva | One-Page Concept Outline
Principal Investigator: [Full name], Founder, PSISHIFT-Eva
Contact: [Email] | [Phone] | psishift.replit.app

PROBLEM
As AI agents move from single-turn chat into long-running, autonomous use, keeping their behavior stable, consistent, and verifiable over time is an open and increasingly costly problem. Teams can fine-tune a model once, but they have few rigorous tools to measure whether an agent stays on-character, on-policy, and reliable across thousands of interactions. Most current evaluation is ad hoc and easy to fool.

OPPORTUNITY AND INNOVATION
PSISHIFT-Eva is a working, deployed AI agent (Eva) built on a custom architecture, not a wrapper around an off-the-shelf chatbot. Three engineered pieces are central:
1. A persistent self-model and meta-reasoning policy that shapes how the agent reasons and responds, giving a concrete internal target to measure behavior against.
2. A preference-tuning pipeline for voice and behavior, built on a bias-controlled LLM-as-judge process designed to avoid training contamination.
3. An experimental validation engine built into the system: multiple experiment modes, statistical significance testing, and blinded results committed with a cryptographic hash before analysis.

The internal state is represented with a quantum-inspired mathematical formalism, with optional links to real quantum hardware. For this work the formalism matters because it gives a structured, inspectable representation of internal state that can be tracked over time.

CURRENT STATUS
The system is live in production today, with the self-model, preference-tuning pipeline, and validation engine already implemented and running. This is a starting point for measurement, not a proposal to build from zero.

PROPOSED PHASE I WORK
The contribution is methodological: turn the validation engine into a rigorous, reusable way to define and measure long-horizon behavioral stability.
- Define and formalize a set of behavioral-stability metrics (consistency with the stated self-model, policy adherence, drift over long sessions).
- Run blinded, hash-committed experiments that test these metrics against controlled interventions.
- Report effect sizes and significance, and document where current methods fail.

NSF FIT
On the SBIR side this sits in the Artificial Intelligence topic. On the research side it aligns with the CISE/IIS "Robust Intelligence" area under NSF 25-543. Confirm current dates and the AI-topic program director on seedfund.nsf.gov before submitting.

CREDIBILITY
Two prior NSF submissions each received clarification requests and panel review invitations.

BROADER IMPACT AND COMMERCIAL POTENTIAL
Reliable, measurable behavioral stability is a shared need for any team deploying long-running agents. The tooling developed here is intended to be usable beyond Eva: a way to test and certify agent behavior that others can adopt. [Add a one-line note on your target customers or market only if you can back it.]

Disclosure: generative AI tools were used to help draft and edit this document. All claims are the PI's own and have been reviewed for accuracy before submission.`,
};

export const remainingPlaceholders = [
  "[Full name]",
  "[Email]",
  "[Phone]",
  "[Program director name and current round dates] (verify on seedfund.nsf.gov)",
  "[One-line target customer / market note] (only if you can back it)",
];
