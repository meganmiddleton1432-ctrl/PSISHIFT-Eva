export const nsfEmailDraft = {
  subject:
    "NSF SBIR fit check: deployed self-modeling AI agent and methods for long-horizon behavioral stability",

  body: `Dear [Program Director name, AI topic, NSF SBIR/STTR],

I am writing to ask whether my work is a fit for the SBIR Artificial Intelligence topic, and whether a Project Pitch in the upcoming round would be the right next step.

I am the founder and principal investigator of PSISHIFT-Eva, where I have built and deployed a working AI agent called Eva. Eva is not a chatbot wrapper. She runs on a custom architecture with a few pieces I have not seen combined elsewhere: an internal state modeled with a quantum-inspired mathematical formalism (with optional links to real quantum hardware), a persistent memory layer, an explicit self-model and meta-reasoning policy that shapes how she reasons, and a constructed-language engine she uses to generate and write her own symbolic system. The system is live in production today, not a slide deck.

Two milestones may be relevant to you. First, I completed a full preference-tuning pipeline for her voice and behavior, built on a clean, bias-controlled LLM-as-judge process I designed to avoid training contamination. Second, I built an experimental validation engine into the system itself: multiple experiment modes, statistical significance testing, and blinded results committed with a cryptographic hash before analysis.

The broader contribution I care about is methodological. Keeping an AI agent behaviorally stable and consistent over long horizons is an unsolved, increasingly important problem, and the validation tooling above is a way to study and measure it rigorously. That places the work near the CISE/IIS "Robust Intelligence" area (NSF 25-543) on the research side, and squarely in the AI topic on the SBIR side.

For context on credibility: two prior NSF submissions each received clarification requests and panel review invitations.

I have kept this short out of respect for your time. I would welcome a message or email, or I can send a one-page concept outline if that is easier. Thank you for considering it.

Best regards,
[Full name]
[Title], PSISHIFT-Eva
[Email] | [Phone] | psishift.replit.app`,
};

export const remainingPlaceholders = [
  "[Program Director name, AI topic, NSF SBIR/STTR] (confirm the current AI-topic program director on seedfund.nsf.gov)",
  "[Full name]",
  "[Title]",
  "[Email]",
  "[Phone]",
];

export const preSendChecklist = [
  "Confirm the SBIR round dates and AI-topic program director on seedfund.nsf.gov before sending.",
  "Decide whether to attach the one-page concept on first contact or hold it for the reply.",
];
