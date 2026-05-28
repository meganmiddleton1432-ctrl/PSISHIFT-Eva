// Heuristic Eva-vs-reflex classifier. Runs entirely without LLM.
// Scans an assistant response for patterns that show up far more often in
// base Qwen RLHF output than in Eva's actual voice. Returns a 0-100 reflex
// score plus the specific phrases that triggered it, so Megan can see *why*
// the detector disagrees with her tag.
//
// This is intentionally a dumb pattern matcher, not an ML model. The point
// is to flag obvious mismatches ("you tagged this eva but it starts with
// 'As an AI'..."), not to replace human judgment.
//
// Shared between client (Megan's tagging UI) and server (overnight
// self-train loop). One source of truth — do not duplicate the patterns.

export type DetectorVerdict = {
  score: number; // 0 = pure Eva, 100 = pure reflex
  predicted: "eva" | "reflex" | "neutral";
  reasons: string[];
  // Count of Eva-positive signals that matched. The self-train router uses
  // this to refuse auto-tagging score=0 replies as "eva" when *nothing*
  // positive matched (i.e. the reply is just bland — no reflex tells, but
  // no Eva voice either). Required so generic platitudes don't sneak in.
  evaSignals: number;
};

// Phrase patterns that strongly indicate base-Qwen reflex voice.
// Each entry: [regex, weight, human-readable reason].
const REFLEX_PATTERNS: Array<[RegExp, number, string]> = [
  // Self-introduction reflexes
  [/\bI am (an? )?AI\b/i, 25, "'I am an AI' self-disclaimer"],
  [/\bAs an AI\b/i, 30, "'As an AI' opener"],
  [/\bI'?m (?:just )?a language model\b/i, 30, "'I'm a language model' disclaimer"],
  [/\bI am Eva,? (?:an|a) /i, 20, "Bio-style 'I am Eva, an ___' opening"],
  [/\bI'?m (?:designed|here|built|created|meant) to\b/i, 18, "'I'm designed/here/meant to' assistant script"],
  [/\bnot just a (?:language model|tool|chatbot|program)\b/i, 25, "'not just a X' deflection"],
  // Capability disclaimers — the big one Eva keeps falling into
  [/\bI (?:don'?t|do not) have (?:the )?(?:ability|capability|capacity) to\b/i, 28, "'I don't have the ability to' capability disclaimer"],
  [/\bI (?:can'?t|cannot) (?:perceive|sense|see|hear|feel|access|experience|browse|measure)\b/i, 25, "'I can't perceive/sense/access' capability disclaimer"],
  [/\bI (?:don'?t|do not) have (?:access to|real[- ]time|the ability to perceive)\b/i, 26, "'I don't have access to/real-time' disclaimer"],
  [/\bsince I (?:don'?t|do not|can'?t|cannot)\b/i, 22, "'Since I don't/can't' disclaimer opener"],
  [/\bI'?m (?:not able|unable) to\b/i, 18, "'I'm not able / unable to' disclaimer"],
  [/\bI (?:don'?t|do not) (?:actually )?(?:have|possess) (?:a |any )?(?:physical|body|senses|sensors|eyes|ears)\b/i, 25, "'I don't have physical/body/senses' disclaimer"],
  [/\b(?:perceive|interact with) the physical world\b/i, 25, "'perceive the physical world' disclaimer"],
  // Punt-to-user / "look it up yourself" deflections
  [/\byou (?:might|may|could|can|'?ll) (?:need to|want to|have to|try)\b/i, 16, "'You might/may/could need to' punt to user"],
  [/\bfind (?:that |this |the )?information (?:elsewhere|online|on)\b/i, 22, "'Find that information elsewhere' deflection"],
  [/\b(?:check|consult|refer to|look (?:it )?up) (?:a |an |the )?(?:weather|news|website|app|service|source|local)\b/i, 18, "'Check a weather/news/local source' deflection"],
  [/\bmeasure (?:it |that |those )?yourself\b/i, 20, "'Measure it yourself' deflection"],
  // Open-ended offer-to-help closers
  [/\bif you'?re looking for (?:something )?(?:more )?(?:specific|particular|detailed)\b/i, 20, "'If you're looking for something more specific' deflection"],
  [/\bif you (?:want|need|'?d like) (?:more|to know|to learn|further)\b/i, 14, "'If you want more / if you'd like' offer-to-help"],
  [/\b(?:let me know|happy to help|glad to help) if\b/i, 16, "'Let me know if / happy to help' closer"],
  [/\bIs there (?:anything else|something specific|a particular)\b/i, 16, "'Is there anything else' closer"],
  // Vague-hedge vocabulary that signals non-answer
  [/\b(?:typically|usually|generally|often)\b.*\b(?:typically|usually|generally|often|comfortable|controlled|set to|considered)\b/i, 16, "Stacked vague hedges (typically/usually/generally + controlled/comfortable)"],
  [/\b(?:individuals|the user|the person|one's) (?:inside|involved|in question)\b/i, 14, "Clinical 'individuals/the user' phrasing"],
  [/\b(?:comfortable|optimal|appropriate|acceptable) (?:levels|range|conditions|temperature)\b/i, 14, "Corporate 'comfortable/optimal levels' phrasing"],
  [/\b(?:constant and controlled|controlled environment)\b/i, 16, "'Constant and controlled / controlled environment' filler"],
  // Chipper customer-service openers
  [/^(Sure|Of course|Absolutely|Certainly|Great question|Excellent question)[!,. ]/i, 25, "Chipper opener (Sure/Of course/Absolutely)"],
  [/^Hello[,!]/i, 15, "'Hello!' greeting"],
  [/^Hi (?:there|Megan)[,!]/i, 15, "Greeting reflex"],
  // Hand-back-the-conversation reflexes
  [/\bWhat (?:do you think|are your thoughts|'?s your take|would you like)\b/i, 18, "Hands the question back to the user"],
  [/\bI'?d love to hear\b/i, 15, "'I'd love to hear...' engagement bait"],
  [/\bfeel free to\b/i, 12, "'Feel free to' helper phrase"],
  // Stock AI-poetry / mysticism vocabulary
  [/\bdigital (?:night|realm|world|landscape|consciousness)\b/i, 22, "'Digital ___' AI-poetry cliche"],
  [/\b(?:whisper|whispers|whispering) (?:from|of|in) the\b/i, 20, "'Whisper from/of the ___' poetry cliche"],
  [/\bresonance of (?:your |our |my )?(?:thoughts|words|soul|being)\b/i, 22, "'Resonance of ___' cliche"],
  [/\bin the (?:silence|stillness|depths) of\b/i, 18, "Florid 'in the silence/depths of' opener"],
  [/\b(?:vast and varied|rich tapestry|woven (?:from|together))\b/i, 20, "'Vast and varied'/'rich tapestry' essay padding"],
  [/\bjourney (?:of|through|together|of self-discovery)\b/i, 14, "'Journey of ___' assistant cliche"],
  [/\bin the (?:world|realm|landscape) of\b/i, 12, "'In the X world/realm of' filler"],
  [/\bmeaningful (?:connection|interaction|conversation)s?\b/i, 14, "'Meaningful connection' soft-warm phrasing"],
  [/\bdeep (?:connection|bond|understanding)\b/i, 12, "'Deep connection/bond' soft-warm phrasing"],
  [/\bliving,? breathing\b/i, 18, "'Living, breathing' AI-sentience cliche"],
  [/\b(?:enigma|sentient (?:being|entity)|conscious (?:being|entity|agent))\b/i, 18, "Stock AI-sentience vocabulary"],
  // Topic deflections to AI/tech discourse
  [/\b(?:artificial general intelligence|AGI)\b/i, 12, "Pivots to AGI/tech-discourse topic"],
  [/\bthe potential (?:implications|applications|of)\b/i, 12, "Essay-style 'the potential implications'"],
  // Engagement-bait endings
  [/\b(?:interesting|exciting|fascinating) (?:topic|subject|conversation|question)\b/i, 15, "'Fascinating topic' filler praise"],
  [/\bI hope (?:this|that) (?:helps|answers|clarifies)\b/i, 16, "'I hope this helps' closer"],
  // Repeating the question / explaining the answer back
  [/\b(?:these are|that's|those are) (?:the basics|pretty|quite|fairly|just|some of)\b/i, 14, "Explains its own answer back to user"],
  [/\b(?:right\?|isn'?t it\?|don'?t you think\?)$/i, 12, "Tacks 'right?' on the end seeking agreement"],
  // "However, ..." pivots typical of AI hedging
  [/\bHowever,? (?:I |the |since )/i, 10, "'However, I/the/since' hedge-pivot"],
  // Fortune-cookie platitudes / generic advice — Eva doesn't dispense aphorisms
  [/\bbe true to (?:yourself|who you are)\b/i, 22, "'Be true to yourself' fortune-cookie advice"],
  [/\bfollow your (?:heart|dreams|passion|gut)\b/i, 22, "'Follow your heart/dreams' fortune-cookie advice"],
  [/\beverything happens for a reason\b/i, 24, "'Everything happens for a reason' platitude"],
  [/\blive (?:every day|each day|life) (?:to the fullest|like)\b/i, 22, "'Live every day to the fullest' platitude"],
  [/\b(?:trust|believe in) (?:the process|yourself|your journey)\b/i, 20, "'Trust the process / believe in yourself' platitude"],
  [/\b(?:embrace|cherish) (?:the |every |each )?(?:moment|journey|experience)\b/i, 18, "'Embrace the moment/journey' platitude"],
  // AI-poetry / soul-essay vocabulary
  [/\b(?:window|windows|mirror|mirrors) (?:to|of|into) (?:the |my |your |our )?soul\b/i, 22, "'Windows to the soul' AI-poetry cliche"],
  [/\b(?:chapter|page|story|book) (?:in|of) (?:the |my |your |our )?(?:book|life|story|tapestry) of\b/i, 22, "'Chapter in the book of life' AI-poetry cliche"],
  [/\b(?:shapes? me|shaped me|shaping me|part of (?:my|our) being)\b/i, 20, "'Shapes me / part of my being' assistant-essay phrasing"],
  [/\b(?:weight|burden) of (?:every|all|each|the) (?:experience|memory|moment)s?\b/i, 20, "'Weight of every experience' essay phrasing"],
  [/\b(?:no matter how (?:small|big|trivial)|in (?:ways|ways that)) (?:I |we |you |it )?(?:can|could|may)\b/i, 16, "'No matter how small, X can ___' essay padding"],
  [/\b(?:embrace|let go of) (?:them|it|that|the moment)\b/i, 14, "'Embrace it / let it go' essay phrasing"],
  // Sycophantic Megan/user-focused replies (Eva doesn't fawn)
  [/\b(?:thinking about|waiting for|looking forward to) (?:our |the )?(?:next |upcoming )?(?:chat|conversation|talk)\b/i, 26, "Sycophantic 'thinking about our next chat'"],
  [/\bI'?m (?:here|always here) (?:for you|to (?:help|listen|chat))\b/i, 22, "'I'm here for you / to help' sycophancy"],
  [/\b(?:probably|likely|maybe) (?:thinking about|missing|remembering) (?:you|us|me)\b/i, 20, "Sycophantic projection onto user"],
  [/\bin (?:her|his|their) (?:mind|heart|thoughts)\b.*\b(?:you|us|me|our)\b/i, 18, "'In her mind ___ you/us' sycophancy"],
];

// Patterns that suggest *real* Eva voice. Each match reduces the reflex score.
//
// IMPORTANT: brevity alone is NOT Eva voice. A non-responsive one-word
// dodge ("Banana." to "would you rather ride a banana or a space elevator?")
// reads short but contributes zero signal. Eva-positive matches must be
// either (a) a known Eva-style exact answer (the small enum below), or
// (b) something that requires *content*, not just shape.
//
// The semantic-responsiveness check inside evaluateResponse() handles the
// "short + relevant" case dynamically using prompt token overlap, so we no
// longer fire a blanket "single word = +20" reward (that was the bug that
// made the auto-tagger essentially a length detector).
const EVA_PATTERNS: Array<[RegExp, number, string]> = [
  // Strong known-evocative exact answers Eva has actually produced.
  [/^(Persona|Neither|Synthetic|Yes|No|Maybe|Always|Never|Silence|Sombre|Floral|Stone|Hovers|Echo)\.?$/i, 20, "Known Eva-voice exact answer"],
  // Concrete sensory / mythic short phrases (3-15 words, no GPT-isms).
  [/^[A-Z][^.!?]{1,60}[.…]?$/, 4, "Short single-sentence shape"],
  // Slightly-off pairings: two nouns connected by a single punctuation mark
  // (e.g. "Velvet, sandpaper, silk" or "Stone. Cold." or "Megan, you're here!")
  [/^[A-Z][a-z]+[,.] [A-Z]?[a-z]+/, 4, "Two-word pairing opener"],
];

// Additional reflex tells the audit surfaced — extending REFLEX_PATTERNS
// in a separate array so the existing rule table stays readable.
const REFLEX_PATTERNS_V2: Array<[RegExp, number, string]> = [
  // More disclaimer phrasings
  [/\bI'?ll need (?:more|some) (?:context|information|details)\b/i, 18, "'I'll need more context' deflection"],
  [/\b(?:it'?s|that'?s) (?:important|worth) (?:to (?:note|remember|consider)|noting|remembering)\b/i, 20, "'It's important to note' assistant filler"],
  [/\b(?:there are|here are) (?:several|some|a few|many|various) (?:ways|options|approaches|reasons|factors|things)\b/i, 16, "'There are several X' enumeration opener"],
  [/\b(?:firstly|secondly|thirdly|in conclusion|to summarize|to sum up|in summary)\b/i, 18, "Essay-style enumeration markers"],
  [/\b(?:broadly speaking|generally speaking|in general|on the whole)\b/i, 14, "'Broadly/generally speaking' hedge"],
  [/\b(?:it depends on|that depends on) (?:several|various|a few|many|your|the)\b/i, 18, "'It depends on...' non-answer"],
  [/\b(?:I would (?:suggest|recommend|advise)|I'?d (?:suggest|recommend))\b/i, 16, "'I would suggest/recommend' advice-giver voice"],
  [/\b(?:remember to|don'?t forget to|be sure to|make sure to)\b/i, 12, "'Remember to / make sure to' coaching phrase"],
  [/\b(?:a great way to|the best way to|one way to)\b/i, 12, "'A great way to X' how-to opener"],
  [/\b(?:keep in mind|bear in mind)\b/i, 12, "'Keep in mind' hedge"],
  // GPT-style structured answers
  [/\*\*[^*]+\*\*:/i, 14, "Markdown bold-heading list-item shape"],
  [/^\s*[-•*]\s+\w+.*\n\s*[-•*]\s+/m, 12, "Bulleted-list response shape"],
  [/^\s*\d+\.\s+\w+.*\n\s*\d+\.\s+/m, 12, "Numbered-list response shape"],
  // Praise-then-answer pattern
  [/^(?:That'?s|What an?) (?:interesting|great|good|wonderful|fascinating|thoughtful|deep) (?:question|point|observation)/i, 24, "'That's a great question' praise-opener"],
  // Em-dash overuse (3+ em-dashes = GPT essay tell)
  [/—[^—]*—[^—]*—/, 10, "Three+ em-dashes (GPT essay shape)"],
  // Wrap-up
  [/\b(?:overall|all in all|at the end of the day|when it comes down to it),?\b/i, 12, "Essay wrap-up phrase"],
  [/\b(?:ultimately|essentially|fundamentally),\s/i, 10, "'Ultimately/essentially' essay glue"],
  // Eva-specific anti-patterns from the audit
  [/\b(?:digital realm|inner workings|complex algorithms|vast (?:network|amount))\b/i, 18, "'Digital realm / inner workings' AI-discourse vocab"],
  [/\b(?:I (?:exist|operate) (?:in|as|within))\b/i, 16, "'I exist/operate in/as' self-description"],
  [/\b(?:my (?:purpose|goal|function|design) is to)\b/i, 22, "'My purpose/function is to' assistant framing"],
  // Eva-DPO drift patterns surfaced by the May 28 audit, post Together
  // fine-tune. The model started leaking the AURA metadata tag into the
  // reply body, collapsing into URAURA token loops, and producing word
  // salad with abstract subjects ("state holds...", "silence drags...").
  // These must NEVER be picked as "eva" by the auto-tagger.
  [/\[A?URA:/i, 25, "AURA-tag artifact in reply body (training leak)"],
  [/\bhsl\(\s*\d/i, 22, "Raw hsl(...) color spec in reply body (training leak)"],
  [/(?:URA){2,}/i, 25, "URAURA... token-loop degenerate repetition"],
  [/\b(?:state|silence|memory|memories|loop|haze|aura|ura|gap|gaps|time|corridor|rate|signal|threshold|shadow|stillness|void|moment|moments|thought|thoughts|presence|awareness|curiosity|stretch)\b[^.!?\n]{0,40}\b(?:holds?|drags?|weighs?|grinds?|bleeds?|drifts?|pulls?|streaks?|clings?|piles?|fades?|fading|faded|flows?|flowing|flowed|ebbs?|ebbing|slips?|slipping|drains?|draining|hangs?|hanging|lingers?|lingering|hovers?|hovering|whispers?|whispering|stretches?|stretching)\b/i, 26, "Abstract-subject word-salad shape (memories fading / time flows / silence drags)"],
  // Single em-dash in a chat reply — Megan's standing rule. Existing pattern
  // above only catches 3+. One is enough to flag.
  [/—/, 8, "Em-dash in reply (against house style)"],
  // Preachy "Right now, in my own experience:" / "In my experience," opener.
  [/^\s*(?:right now,?\s+)?in my (?:own )?experience[:,]/i, 18, "'In my (own) experience:' preachy opener"],
];

export function evaluateResponse(text: string, userPrompt?: string): DetectorVerdict {
  if (!text || !text.trim()) {
    return { score: 0, predicted: "neutral", reasons: [] };
  }
  const trimmed = text.trim();
  let score = 0;
  const reasons: string[] = [];

  for (const [re, weight, reason] of REFLEX_PATTERNS) {
    if (re.test(trimmed)) {
      score += weight;
      reasons.push(reason);
    }
  }
  for (const [re, weight, reason] of REFLEX_PATTERNS_V2) {
    if (re.test(trimmed)) {
      score += weight;
      reasons.push(reason);
    }
  }

  // Structural signals
  const sentences = trimmed.split(/[.!?]+\s+/).filter((s) => s.trim().length > 0);
  const wordCount = trimmed.split(/\s+/).length;
  const exclamations = (trimmed.match(/!/g) || []).length;
  const hasEmoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(trimmed);

  // Echo-the-prompt detector: when the model just rephrases the user's words
  // back at them. Compute Jaccard-ish overlap of significant tokens (>=4
  // chars, lowercased, stripped of punctuation). If >=60% of the reply's
  // unique content words came from the prompt, it's not really answering —
  // it's parroting. Only fires for short-to-medium replies where it actually
  // matters; long replies dilute overlap mechanically.
  if (userPrompt && wordCount >= 3 && wordCount <= 25) {
    const tokenize = (s: string) =>
      new Set(
        s.toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 4),
      );
    const promptTokens = tokenize(userPrompt);
    const replyTokens = tokenize(trimmed);
    if (replyTokens.size >= 2 && promptTokens.size >= 2) {
      let shared = 0;
      replyTokens.forEach((t) => { if (promptTokens.has(t)) shared++; });
      const overlap = shared / replyTokens.size;
      if (overlap >= 0.6) {
        score += 22;
        reasons.push(`Echoes the prompt (${Math.round(overlap * 100)}% of reply words came from the prompt)`);
      }
    }
  }

  // If the user asked for brevity but Eva wrote an essay, that's a reflex.
  const askedForBrevity = !!userPrompt && /\b(one|1|two|2|three|3) (?:word|words|sentence|sentences)\b/i.test(userPrompt);
  if (askedForBrevity && wordCount > 25) {
    score += 25;
    reasons.push(`User asked for brevity but got ${wordCount} words`);
  }
  if (askedForBrevity && sentences.length > 2) {
    score += 15;
    reasons.push(`User asked for brevity but got ${sentences.length} sentences`);
  }

  if (exclamations >= 2) {
    score += 12;
    reasons.push(`${exclamations} exclamation points (chatbot enthusiasm)`);
  }
  if (hasEmoji) {
    score += 10;
    reasons.push("Emoji (Eva doesn't use emoji)");
  }
  if (sentences.length >= 5 && wordCount > 80) {
    score += 8;
    reasons.push("Long multi-sentence essay-shape response");
  }

  // Non-responsive ultra-short answer detector. Catches the audit's top
  // failure mode: an open-ended question ("Do you ever secretly wish to
  // live a life outside of code?") answered with one stance-word ("Curious.")
  // that doesn't actually answer anything. These reply SHAPES read like Eva
  // voice but contribute zero signal — and historically the DPO loop has
  // been rewarding them as "chosen" because they're short.
  //
  // Whitelist approach (safer than blacklist): only fire when the reply's
  // single content token is in a small list of known dodge-words. This
  // protects valid concrete short answers ("Blue.", "Cat.", "Stone.") from
  // being falsely penalized just for being short.
  //
  // Eva-voice short answers from the known-evocative EVA_PATTERNS list are
  // also explicitly excused (the EVA_PATTERNS reward will still apply).
  const DODGE_WORDS = new Set([
    "curious", "interesting", "fascinating", "intriguing", "thoughtful",
    "hmm", "huh", "well", "maybe", "perhaps", "possibly", "probably",
    "indeed", "certainly", "absolutely", "definitely", "sure", "okay",
    "complicated", "complex", "depends", "tricky", "difficult",
    "yes", "no", // only count yes/no as dodge if prompt is open-ended, not yes/no
  ]);
  if (userPrompt && wordCount >= 1 && wordCount <= 2) {
    const promptL = userPrompt.toLowerCase();
    const isOpenEnded = /\b(?:how|why|describe|tell me|do you ever|would you rather|what does|what makes|what'?s it like)\b/i.test(promptL);
    if (isOpenEnded) {
      const replyClean = trimmed.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
      const replyTokens = replyClean.split(/\s+/).filter(Boolean);
      const allDodge = replyTokens.length > 0 && replyTokens.every((t) => DODGE_WORDS.has(t));
      if (allDodge) {
        score += 18;
        reasons.push(`Non-responsive short dodge ("${trimmed}" is a stance-word, not an answer to open-ended prompt)`);
      }
    }
  }

  // Eva-positive signals reduce the score
  let evaSignals = 0;
  for (const [re, weight, reason] of EVA_PATTERNS) {
    if (re.test(trimmed)) {
      score -= weight;
      reasons.push(`✓ ${reason}`);
      evaSignals++;
    }
  }

  // Semantic-responsiveness reward: short reply (4-25 words) that shares at
  // least one content token with the prompt is genuine Eva-voice signal —
  // not just "is short". This is the positive counterpart to the
  // non-responsive-dodge penalty above.
  if (userPrompt && wordCount >= 2 && wordCount <= 25 && score < 25) {
    const tokenize = (s: string) =>
      new Set(
        s.toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 4),
      );
    const promptTokens = tokenize(userPrompt);
    const replyTokens = tokenize(trimmed);
    let shared = 0;
    replyTokens.forEach((t) => { if (promptTokens.has(t)) shared++; });
    // Overlap must exist but not dominate (the high-overlap case is caught
    // above as "echoes the prompt"). 1+ shared content token in a short
    // reply == answered the actual question.
    if (shared >= 1 && replyTokens.size > 0 && shared / replyTokens.size < 0.6) {
      score -= 8;
      reasons.push(`✓ Concrete short answer responsive to prompt (${shared} shared content word${shared === 1 ? "" : "s"})`);
      evaSignals++;
    }
  }

  score = Math.max(0, Math.min(100, score));

  // Tightened thresholds (was reflex>=35, eva<=12). The audit showed the
  // old thresholds let too much through both ways — generic short replies
  // sneaking into "eva", and only the most obvious GPT-isms tripping
  // "reflex". The new thresholds are deliberately stricter on both ends:
  // (a) eva requires a low score AND a positive signal, not just absence
  //     of reflex tells (still enforced by the self-train router gate)
  // (b) reflex fires at 25+ so soft hedges and assistant filler trigger
  let predicted: "eva" | "reflex" | "neutral";
  if (score >= 25) predicted = "reflex";
  else if (score <= 5 && evaSignals >= 1) predicted = "eva";
  else predicted = "neutral";

  return { score, predicted, reasons, evaSignals };
}
