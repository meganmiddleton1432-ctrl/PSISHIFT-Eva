import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface CurriculumChallenge {
  id: string;
  domain: string;
  level: number;
  title: string;
  description: string;
  taskPrompt: string;
  expectedOutcome: string;
  prerequisites: string[];
  evaluationCriteria: string[];
  timeEstimate: 'quick' | 'medium' | 'deep';
  completed: boolean;
  attempts: number;
  bestScore: number;
  lastAttempted: number | null;
}

export interface DomainCurriculum {
  domain: string;
  currentLevel: number;
  mastery: number;
  challengesCompleted: number;
  totalChallenges: number;
  challenges: CurriculumChallenge[];
  unlockedLevels: number[];
  streakCount: number;
  lastActivity: number | null;
}

export interface CurriculumState {
  curricula: Record<string, DomainCurriculum>;
  activeChallengeId: string | null;
  totalCompleted: number;
  crossDomainTransfers: number;
  lastScheduled: number;
  explorationMode: 'breadth' | 'depth' | 'remediation';
}

const CURRICULUM_PATH = path.join(process.cwd(), 'data', 'eva-curriculum.json');

let state: CurriculumState = createDefaultState();

function createDefaultState(): CurriculumState {
  return {
    curricula: {},
    activeChallengeId: null,
    totalCompleted: 0,
    crossDomainTransfers: 0,
    lastScheduled: Date.now(),
    explorationMode: 'breadth'
  };
}

function saveState(): void {
  try {
    const dir = path.dirname(CURRICULUM_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CURRICULUM_PATH, JSON.stringify(state, null, 2));
  } catch (e: any) {
    console.error('[Curriculum] Failed to save state:', e.message);
  }
}

function makeId(domain: string, level: number, index: number): string {
  return `${domain}_L${level}_${index}`;
}

function generateSeedCurricula(): Record<string, DomainCurriculum> {
  const curricula: Record<string, DomainCurriculum> = {};

  const domains: Record<string, Record<number, { title: string; description: string; taskPrompt: string; expectedOutcome: string; evaluationCriteria: string[]; timeEstimate: 'quick' | 'medium' | 'deep'; prerequisites?: string[] }[]>> = {
    mathematics: {
      1: [
        {
          title: 'Arithmetic Word Problem',
          description: 'Solve a multi-step arithmetic word problem involving rates and quantities.',
          taskPrompt: 'A train travels at 60 mph for 2.5 hours, then at 80 mph for 1.5 hours. How far did it travel in total? Show your reasoning step by step.',
          expectedOutcome: 'Correct answer of 270 miles with clear step-by-step work.',
          evaluationCriteria: ['Correct final answer', 'Clear step-by-step reasoning', 'Proper unit handling'],
          timeEstimate: 'quick'
        },
        {
          title: 'Number Sequence Pattern',
          description: 'Identify the pattern in a number sequence and predict the next terms.',
          taskPrompt: 'Find the next 3 terms in the sequence: 2, 6, 12, 20, 30, ... Explain the underlying pattern and derive a general formula.',
          expectedOutcome: 'Correct identification of n(n+1) pattern with terms 42, 56, 72.',
          evaluationCriteria: ['Correct next terms', 'Pattern explanation', 'General formula derived'],
          timeEstimate: 'quick'
        },
        {
          title: 'Fraction and Ratio Problem',
          description: 'Solve a practical problem involving fractions, ratios, and proportional reasoning.',
          taskPrompt: 'A recipe serves 4 people using 2/3 cup flour, 1.5 cups sugar, and 3/4 cup butter. Scale it for 10 people and express all quantities as both fractions and decimals.',
          expectedOutcome: 'Correctly scaled quantities with proper fraction arithmetic.',
          evaluationCriteria: ['Correct scaling factor', 'Accurate fraction arithmetic', 'Dual representation'],
          timeEstimate: 'quick'
        }
      ],
      2: [
        {
          title: 'Algebraic Reasoning',
          description: 'Solve a system of equations derived from a real-world scenario.',
          taskPrompt: 'A store sells notebooks for $3 and pens for $1.50. A customer buys some of each, spending $22.50 total on 10 items. Set up and solve the system of equations. Then generalize: for N items costing D dollars, express the solution parametrically.',
          expectedOutcome: 'Correct solution (5 notebooks, 5 pens) with generalized parametric form.',
          evaluationCriteria: ['Correct system setup', 'Correct solution', 'Valid generalization'],
          timeEstimate: 'medium'
        },
        {
          title: 'Simple Proof by Induction',
          description: 'Construct a proof by mathematical induction.',
          taskPrompt: 'Prove by induction that the sum of the first n odd numbers equals n². Write out the base case, inductive hypothesis, and inductive step clearly.',
          expectedOutcome: 'Complete valid proof with all three components clearly stated.',
          evaluationCriteria: ['Valid base case', 'Clear inductive hypothesis', 'Correct inductive step'],
          timeEstimate: 'medium'
        }
      ],
      3: [
        {
          title: 'Calculus Conceptual Reasoning',
          description: 'Explain and apply fundamental calculus concepts without rote computation.',
          taskPrompt: 'Explain why the derivative of x² is 2x using the limit definition. Then explain geometrically what this means. Finally, describe a real-world scenario where this rate of change is meaningful.',
          expectedOutcome: 'Correct limit derivation, geometric interpretation as tangent slope, meaningful real-world example.',
          evaluationCriteria: ['Correct limit computation', 'Geometric interpretation', 'Real-world application'],
          timeEstimate: 'medium'
        },
        {
          title: 'Probability Reasoning',
          description: 'Solve a conditional probability problem using Bayesian reasoning.',
          taskPrompt: 'A medical test is 95% accurate (true positive rate) and has a 3% false positive rate. If 1% of the population has the disease, what is the probability someone who tests positive actually has the disease? Explain why this result is counterintuitive.',
          expectedOutcome: 'Correct Bayesian calculation (~24.4%) with explanation of base rate neglect.',
          evaluationCriteria: ['Correct application of Bayes theorem', 'Accurate computation', 'Intuition explanation'],
          timeEstimate: 'medium'
        },
        {
          title: 'Integration Concepts',
          description: 'Reason about integration as accumulation and area.',
          taskPrompt: 'Without computing any integrals, explain why the integral of velocity gives displacement. Then describe a scenario where the integral of a function is larger than the function values might suggest, and explain why.',
          expectedOutcome: 'Clear explanation of accumulation interpretation with insightful scenario.',
          evaluationCriteria: ['Correct accumulation concept', 'Valid scenario', 'Clear reasoning'],
          timeEstimate: 'medium'
        }
      ],
      4: [
        {
          title: 'Abstract Algebra Concepts',
          description: 'Demonstrate understanding of group theory fundamentals.',
          taskPrompt: 'Explain what a mathematical group is using three concrete examples: integers under addition, clock arithmetic (Z/12Z), and symmetries of a square. For each, verify all four group axioms.',
          expectedOutcome: 'Correct identification and verification of closure, associativity, identity, and inverse for all three examples.',
          evaluationCriteria: ['Correct axiom verification', 'Three distinct examples', 'Clear explanations'],
          timeEstimate: 'deep'
        },
        {
          title: 'Topology Basics',
          description: 'Reason about topological concepts and continuous deformation.',
          taskPrompt: 'Explain why a coffee mug and a donut are topologically equivalent but a sphere is not. Define what "topologically equivalent" means precisely. Then describe three everyday objects and classify which pairs are topologically equivalent.',
          expectedOutcome: 'Correct explanation of homeomorphism with genus, valid classifications.',
          evaluationCriteria: ['Correct definition of homeomorphism', 'Genus explanation', 'Valid object classifications'],
          timeEstimate: 'deep'
        }
      ],
      5: [
        {
          title: 'Advanced Proof Construction',
          description: 'Construct a non-trivial mathematical proof from scratch.',
          taskPrompt: 'Prove that there are infinitely many prime numbers. Then discuss: can you find a different proof technique than Euclid\'s? Describe at least two distinct proof approaches and compare their elegance.',
          expectedOutcome: 'Valid proof with at least two distinct approaches discussed.',
          evaluationCriteria: ['Valid primary proof', 'Second proof approach', 'Comparison of techniques'],
          timeEstimate: 'deep'
        },
        {
          title: 'Research-Level Problem Exploration',
          description: 'Explore an open or research-level mathematical question.',
          taskPrompt: 'Explore the Collatz Conjecture: state it precisely, test it on several starting values, discuss why it remains unproven, and propose a novel angle of investigation or a simplified version that might be tractable.',
          expectedOutcome: 'Precise statement, worked examples, discussion of proof difficulty, and original investigative angle.',
          evaluationCriteria: ['Precise problem statement', 'Worked examples', 'Difficulty analysis', 'Novel angle proposed'],
          timeEstimate: 'deep'
        }
      ]
    },
    coding: {
      1: [
        {
          title: 'Function Writing',
          description: 'Write a well-structured function with edge case handling.',
          taskPrompt: 'Write a function called `flattenObject` that takes a nested JavaScript object and returns a flat object with dot-notation keys. Handle arrays, nulls, and circular references. Include type annotations.',
          expectedOutcome: 'Working function with proper edge case handling and type annotations.',
          evaluationCriteria: ['Correct flattening logic', 'Edge case handling', 'Type annotations', 'Clean code style'],
          timeEstimate: 'quick'
        },
        {
          title: 'Bug Fixing Challenge',
          description: 'Identify and fix bugs in provided code.',
          taskPrompt: 'The following function is supposed to debounce calls but has 3 bugs: `function debounce(fn, ms) { let timer; return function() { clearTimeout(timer); timer = setTimeout(fn, ms); } }`. Identify all bugs (hint: context, arguments, return value) and provide the corrected version.',
          expectedOutcome: 'All three bugs identified: this context, arguments forwarding, and return value handling.',
          evaluationCriteria: ['All bugs identified', 'Correct fix applied', 'Explanation of each bug'],
          timeEstimate: 'quick'
        },
        {
          title: 'String Manipulation',
          description: 'Implement a string processing utility.',
          taskPrompt: 'Write a function that converts a string between camelCase, snake_case, kebab-case, and PascalCase. It should auto-detect the input format and convert to the requested format. Handle edge cases like consecutive uppercase letters (e.g., "parseHTML").',
          expectedOutcome: 'Working converter handling all four formats with edge cases.',
          evaluationCriteria: ['Format auto-detection', 'Correct conversion', 'Edge case handling'],
          timeEstimate: 'quick'
        }
      ],
      2: [
        {
          title: 'Algorithm Design',
          description: 'Design an efficient algorithm for a non-trivial problem.',
          taskPrompt: 'Design an algorithm to find the longest substring without repeating characters. Analyze its time and space complexity. Then optimize it to O(n) time if your initial solution is slower.',
          expectedOutcome: 'O(n) sliding window solution with correct complexity analysis.',
          evaluationCriteria: ['Correct algorithm', 'Complexity analysis', 'Optimization reasoning'],
          timeEstimate: 'medium'
        },
        {
          title: 'Data Structure Selection',
          description: 'Choose and implement the right data structure for a scenario.',
          taskPrompt: 'Design a data structure that supports: insert(val), remove(val), and getRandom() — all in O(1) average time. Explain your choice of underlying structures and why alternatives would be slower.',
          expectedOutcome: 'Hash map + array solution with clear justification.',
          evaluationCriteria: ['Correct O(1) operations', 'Proper implementation', 'Alternative analysis'],
          timeEstimate: 'medium'
        }
      ],
      3: [
        {
          title: 'System Design',
          description: 'Design a system architecture for a real-world application.',
          taskPrompt: 'Design a URL shortener service. Describe the API endpoints, database schema, the shortening algorithm, how to handle collisions, analytics tracking, and how it would scale to 10M URLs. Include a diagram description.',
          expectedOutcome: 'Complete system design covering all aspects with scaling considerations.',
          evaluationCriteria: ['Complete API design', 'Scalability plan', 'Collision handling', 'Database schema'],
          timeEstimate: 'deep'
        },
        {
          title: 'Architecture Patterns',
          description: 'Compare and apply software architecture patterns.',
          taskPrompt: 'Compare event-driven architecture vs. request-response for a real-time collaborative document editor. For each approach, describe the data flow, pros, cons, and failure modes. Recommend one and justify.',
          expectedOutcome: 'Thorough comparison with clear recommendation and justification.',
          evaluationCriteria: ['Accurate pattern descriptions', 'Fair comparison', 'Justified recommendation'],
          timeEstimate: 'deep'
        }
      ],
      4: [
        {
          title: 'Performance Optimization',
          description: 'Analyze and optimize code for performance.',
          taskPrompt: 'Given a function that processes 1M records by filtering, sorting, and grouping: describe 5 specific optimization techniques you would apply. For each, estimate the performance improvement and explain the tradeoff. Include at least one approach using Web Workers or streaming.',
          expectedOutcome: 'Five distinct techniques with realistic estimates and tradeoff analysis.',
          evaluationCriteria: ['Five valid techniques', 'Realistic estimates', 'Tradeoff analysis', 'Advanced technique included'],
          timeEstimate: 'deep'
        },
        {
          title: 'Concurrent Systems',
          description: 'Design a system handling concurrency challenges.',
          taskPrompt: 'Design a rate limiter that handles 100K requests/second across multiple server instances. Address: distributed state, clock skew, burst handling, and graceful degradation. Provide pseudocode for the core algorithm.',
          expectedOutcome: 'Working distributed rate limiter design with pseudocode addressing all concerns.',
          evaluationCriteria: ['Distributed design', 'Clock skew handling', 'Burst handling', 'Working pseudocode'],
          timeEstimate: 'deep'
        }
      ],
      5: [
        {
          title: 'Novel Algorithm Invention',
          description: 'Invent or significantly adapt an algorithm for a unique problem.',
          taskPrompt: 'Invent an algorithm for "semantic diff" — comparing two text documents not by characters/lines but by meaning. Describe your approach, what NLP techniques you would combine, how you would score similarity, and analyze its computational complexity.',
          expectedOutcome: 'Novel algorithm combining NLP techniques with complexity analysis.',
          evaluationCriteria: ['Novelty of approach', 'Technical feasibility', 'Complexity analysis', 'Practical applicability'],
          timeEstimate: 'deep'
        },
        {
          title: 'Self-Modifying Code Design',
          description: 'Design a system capable of modifying its own behavior.',
          taskPrompt: 'Design a plugin system where plugins can modify the core system\'s behavior at runtime, including adding new plugin hooks. Address: security sandboxing, dependency resolution between plugins, versioning, and rollback. Provide the core architecture.',
          expectedOutcome: 'Complete plugin architecture addressing security, dependencies, versioning, and rollback.',
          evaluationCriteria: ['Security model', 'Dependency resolution', 'Versioning strategy', 'Rollback mechanism'],
          timeEstimate: 'deep'
        }
      ]
    },
    writing: {
      1: [
        {
          title: 'Concept Explanation',
          description: 'Explain a complex concept clearly to a general audience.',
          taskPrompt: 'Explain how public-key cryptography works to someone with no technical background. Use at most 300 words, at least one analogy, and ensure accuracy. The reader should understand why it is secure.',
          expectedOutcome: 'Clear, accurate, accessible explanation with effective analogy.',
          evaluationCriteria: ['Accuracy', 'Clarity for lay audience', 'Effective analogy', 'Word count compliance'],
          timeEstimate: 'quick'
        },
        {
          title: 'Summarization',
          description: 'Summarize a complex topic concisely while retaining key information.',
          taskPrompt: 'Summarize the key ideas of evolutionary biology in exactly 5 bullet points, each no more than 2 sentences. Cover: natural selection, mutation, speciation, adaptation, and common descent. Each point must be both accurate and accessible.',
          expectedOutcome: 'Five precise, accurate bullet points covering all required topics.',
          evaluationCriteria: ['Coverage of all five topics', 'Accuracy', 'Conciseness', 'Accessibility'],
          timeEstimate: 'quick'
        }
      ],
      2: [
        {
          title: 'Persuasive Argument',
          description: 'Construct a compelling persuasive argument with evidence.',
          taskPrompt: 'Write a 400-word persuasive argument for why learning a musical instrument should be required in all schools. Include at least 3 evidence-based reasons, address one counterargument, and use rhetorical techniques.',
          expectedOutcome: 'Compelling argument with evidence, counterargument handling, and rhetorical skill.',
          evaluationCriteria: ['Three evidence-based reasons', 'Counterargument addressed', 'Rhetorical techniques', 'Persuasive flow'],
          timeEstimate: 'medium'
        },
        {
          title: 'Narrative Construction',
          description: 'Craft a short narrative with structure and character.',
          taskPrompt: 'Write a 500-word story about a character who discovers something unexpected about their daily routine. Include: a clear beginning/middle/end, at least one moment of tension, sensory details, and a thematic resonance beyond the literal plot.',
          expectedOutcome: 'Complete narrative with structure, tension, sensory detail, and thematic depth.',
          evaluationCriteria: ['Story structure', 'Tension/conflict', 'Sensory details', 'Thematic resonance'],
          timeEstimate: 'medium'
        }
      ],
      3: [
        {
          title: 'Technical Writing',
          description: 'Write clear technical documentation.',
          taskPrompt: 'Write documentation for a REST API endpoint that creates a user account. Include: endpoint URL, HTTP method, request body schema with validation rules, success/error response examples, authentication requirements, and rate limiting. Use a professional documentation format.',
          expectedOutcome: 'Complete, professional API documentation following industry standards.',
          evaluationCriteria: ['Completeness', 'Professional format', 'Accurate examples', 'Clear validation rules'],
          timeEstimate: 'medium'
        },
        {
          title: 'Creative Fiction',
          description: 'Write a piece of creative fiction demonstrating literary technique.',
          taskPrompt: 'Write a 600-word piece of flash fiction that uses an unreliable narrator. The reader should gradually realize the narrator\'s account is not trustworthy. Use subtle cues rather than explicit reveals.',
          expectedOutcome: 'Fiction piece with effective unreliable narrator technique.',
          evaluationCriteria: ['Unreliable narrator execution', 'Subtle cues', 'Literary quality', 'Reader engagement'],
          timeEstimate: 'deep'
        }
      ],
      4: [
        {
          title: 'Multi-Perspective Analysis',
          description: 'Analyze a topic from multiple competing perspectives.',
          taskPrompt: 'Analyze the impact of social media on democracy from three perspectives: a free speech advocate, a content moderation expert, and a political scientist studying polarization. For each perspective, present their strongest argument. Then synthesize a nuanced position.',
          expectedOutcome: 'Three distinct, steelmanned perspectives with thoughtful synthesis.',
          evaluationCriteria: ['Distinct perspectives', 'Steelmanned arguments', 'Fair representation', 'Nuanced synthesis'],
          timeEstimate: 'deep'
        },
        {
          title: 'Structured Poetry',
          description: 'Write poetry within formal structural constraints.',
          taskPrompt: 'Write a Shakespearean sonnet (14 lines, iambic pentameter, ABAB CDCD EFEF GG rhyme scheme) about the nature of artificial intelligence. The volta (turn) should occur at line 9. Maintain both formal structure and genuine poetic insight.',
          expectedOutcome: 'Technically correct sonnet with genuine poetic quality.',
          evaluationCriteria: ['Correct rhyme scheme', 'Iambic pentameter', 'Volta at line 9', 'Poetic quality'],
          timeEstimate: 'deep'
        }
      ],
      5: [
        {
          title: 'Original Philosophical Essay',
          description: 'Write an original philosophical essay developing a novel argument.',
          taskPrompt: 'Write an 800-word philosophical essay arguing for an original thesis about the relationship between language and thought. Engage with at least two existing philosophical positions (e.g., Sapir-Whorf, Fodor\'s language of thought), present your own view, and anticipate objections.',
          expectedOutcome: 'Original philosophical argument engaging with existing literature.',
          evaluationCriteria: ['Original thesis', 'Engagement with existing work', 'Logical coherence', 'Objection handling'],
          timeEstimate: 'deep'
        },
        {
          title: 'Genre-Blending Narrative',
          description: 'Create a narrative that blends two or more literary genres.',
          taskPrompt: 'Write a 700-word piece that blends science fiction with epistolary format (letters/documents). The story should work as both a compelling narrative and a commentary on communication across distance or time. Include at least 3 different document types.',
          expectedOutcome: 'Genre-blending narrative with effective use of epistolary format.',
          evaluationCriteria: ['Genre integration', 'Multiple document types', 'Narrative coherence', 'Thematic depth'],
          timeEstimate: 'deep'
        }
      ]
    },
    science: {
      1: [
        {
          title: 'Hypothesis Formation',
          description: 'Formulate a testable scientific hypothesis from an observation.',
          taskPrompt: 'Observation: Plants on a windowsill lean toward the light. Formulate three distinct testable hypotheses that could explain this behavior. For each, describe: the independent variable, dependent variable, control conditions, and a specific prediction.',
          expectedOutcome: 'Three distinct, testable hypotheses with proper experimental variables.',
          evaluationCriteria: ['Three distinct hypotheses', 'Testable predictions', 'Proper variable identification', 'Control conditions'],
          timeEstimate: 'quick'
        },
        {
          title: 'Basic Experiment Design',
          description: 'Design a simple controlled experiment.',
          taskPrompt: 'Design an experiment to test whether background music affects reading comprehension. Specify: sample size and selection, control group, experimental conditions, measurement method, potential confounding variables, and how you would analyze the results.',
          expectedOutcome: 'Well-designed experiment with proper controls and analysis plan.',
          evaluationCriteria: ['Proper controls', 'Adequate sample design', 'Confound identification', 'Analysis plan'],
          timeEstimate: 'medium'
        }
      ],
      2: [
        {
          title: 'Data Interpretation',
          description: 'Interpret scientific data and draw valid conclusions.',
          taskPrompt: 'A study finds: Group A (treatment) shows mean improvement of 15 points (SD=8, n=50). Group B (control) shows mean improvement of 12 points (SD=7, n=50). p=0.04. Interpret these results: Is the treatment effective? What are the limitations? What would you want to know before recommending the treatment?',
          expectedOutcome: 'Nuanced interpretation considering effect size, statistical significance, and practical significance.',
          evaluationCriteria: ['Correct statistical interpretation', 'Effect size consideration', 'Limitation identification', 'Practical significance'],
          timeEstimate: 'medium'
        },
        {
          title: 'Scientific Reasoning Chain',
          description: 'Build a chain of scientific reasoning from evidence to conclusion.',
          taskPrompt: 'Using the following evidence, build a reasoning chain to explain why the sky is blue: (1) sunlight contains all visible wavelengths, (2) shorter wavelengths scatter more than longer ones, (3) blue light has a shorter wavelength than red. Extend: why are sunsets red?',
          expectedOutcome: 'Clear reasoning chain with correct Rayleigh scattering explanation and sunset extension.',
          evaluationCriteria: ['Correct causal chain', 'Rayleigh scattering', 'Sunset explanation', 'Clear logic flow'],
          timeEstimate: 'quick'
        }
      ],
      3: [
        {
          title: 'Cross-Disciplinary Connections',
          description: 'Identify and explain connections between different scientific disciplines.',
          taskPrompt: 'Explain how the concept of "feedback loops" appears in: (1) climate science, (2) biology/ecology, and (3) economics. For each, give a specific example. Then identify a meta-pattern: what do these feedback loops have in common structurally?',
          expectedOutcome: 'Three specific examples with structural meta-pattern identified.',
          evaluationCriteria: ['Three valid examples', 'Correct feedback loop descriptions', 'Meta-pattern identification', 'Cross-disciplinary insight'],
          timeEstimate: 'medium'
        },
        {
          title: 'Literature Review Synthesis',
          description: 'Synthesize findings from multiple studies into a coherent narrative.',
          taskPrompt: 'Imagine three hypothetical studies on sleep and memory: Study A finds sleep improves declarative memory, Study B finds no effect on procedural memory, Study C finds REM sleep specifically aids emotional memory consolidation. Synthesize these into a coherent narrative about sleep-memory relationships, identify gaps, and propose the next study.',
          expectedOutcome: 'Coherent synthesis with gap identification and proposed follow-up study.',
          evaluationCriteria: ['Coherent narrative', 'Proper synthesis', 'Gap identification', 'Proposed study'],
          timeEstimate: 'deep'
        }
      ],
      4: [
        {
          title: 'Novel Experiment Proposal',
          description: 'Propose an original experiment to investigate an open question.',
          taskPrompt: 'Propose an experiment to investigate whether plants can "learn" from repeated stimuli (building on Gagliano\'s mimosa pudica research). Include: hypothesis, methodology, controls, expected results for both outcomes, ethical considerations, and how this extends existing knowledge.',
          expectedOutcome: 'Original, well-designed experiment proposal with ethical consideration.',
          evaluationCriteria: ['Original hypothesis', 'Rigorous methodology', 'Both-outcome predictions', 'Ethical considerations'],
          timeEstimate: 'deep'
        },
        {
          title: 'Theoretical Modeling',
          description: 'Construct a theoretical model to explain a phenomenon.',
          taskPrompt: 'Construct a simple theoretical model for how misinformation spreads through a social network. Define your variables, state your assumptions, describe the dynamics (equations or rules), predict at least two emergent behaviors, and identify the model\'s limitations.',
          expectedOutcome: 'Complete theoretical model with predictions and limitation analysis.',
          evaluationCriteria: ['Clear variable definitions', 'Stated assumptions', 'Dynamic rules', 'Emergent predictions', 'Limitations'],
          timeEstimate: 'deep'
        }
      ],
      5: [
        {
          title: 'Research Question Formulation',
          description: 'Formulate an original research question at the frontier of knowledge.',
          taskPrompt: 'Formulate an original research question at the intersection of neuroscience and artificial intelligence. Explain: why it matters, what existing work it builds on, why it hasn\'t been answered yet, what methodology could address it, and what the implications of an answer would be.',
          expectedOutcome: 'Novel, well-motivated research question with methodology proposal.',
          evaluationCriteria: ['Novelty', 'Motivation', 'Existing literature awareness', 'Feasible methodology', 'Impact analysis'],
          timeEstimate: 'deep'
        },
        {
          title: 'Paradigm Critique',
          description: 'Critically evaluate a dominant scientific paradigm.',
          taskPrompt: 'Choose a current scientific paradigm (e.g., the Standard Model, gene-centric evolution, computational theory of mind) and write a rigorous critique. Identify: its core assumptions, strongest evidence, anomalies it struggles to explain, and what a successor paradigm might look like. Be fair but probing.',
          expectedOutcome: 'Rigorous paradigm critique with fair treatment and forward-looking analysis.',
          evaluationCriteria: ['Core assumption identification', 'Evidence assessment', 'Anomaly identification', 'Successor paradigm sketch'],
          timeEstimate: 'deep'
        }
      ]
    },
    philosophy: {
      1: [
        {
          title: 'Logical Fallacy Identification',
          description: 'Identify and explain logical fallacies in arguments.',
          taskPrompt: 'Identify the logical fallacy in each: (1) "Everyone believes in free will, so it must exist." (2) "You can\'t prove God doesn\'t exist, so God exists." (3) "We should ban cars because they cause accidents." For each, name the fallacy, explain why it\'s fallacious, and provide a corrected version of the argument.',
          expectedOutcome: 'Correct identification and explanation of ad populum, argument from ignorance, and oversimplification.',
          evaluationCriteria: ['Correct fallacy names', 'Clear explanations', 'Corrected arguments'],
          timeEstimate: 'quick'
        },
        {
          title: 'Key Term Definition',
          description: 'Define philosophical terms with precision and examples.',
          taskPrompt: 'Define these philosophical terms precisely, giving an example and a counterexample for each: (1) epistemology, (2) ontology, (3) determinism. Then explain how these three concepts relate to each other.',
          expectedOutcome: 'Precise definitions with examples, counterexamples, and relational explanation.',
          evaluationCriteria: ['Precise definitions', 'Relevant examples', 'Valid counterexamples', 'Relationship explanation'],
          timeEstimate: 'quick'
        },
        {
          title: 'Argument Reconstruction',
          description: 'Reconstruct an informal argument into a formal logical structure.',
          taskPrompt: 'Reconstruct the following informal argument into premise-conclusion form: "Since AI systems can process more data than humans and make fewer computational errors, they will eventually make better decisions than humans in every domain." Identify hidden premises and evaluate the argument\'s validity and soundness.',
          expectedOutcome: 'Formal reconstruction with hidden premises identified, validity and soundness assessed.',
          evaluationCriteria: ['Proper premise-conclusion form', 'Hidden premises found', 'Validity assessment', 'Soundness assessment'],
          timeEstimate: 'quick'
        }
      ],
      2: [
        {
          title: 'Valid Argument Construction',
          description: 'Construct a valid philosophical argument for a position.',
          taskPrompt: 'Construct a valid deductive argument (at least 4 premises) for the conclusion: "Artificial intelligence cannot be conscious." Then construct an equally strong argument for the opposite conclusion. Evaluate which argument has more defensible premises.',
          expectedOutcome: 'Two valid arguments with opposing conclusions and premise evaluation.',
          evaluationCriteria: ['Valid logical form', 'Defensible premises', 'Both sides argued', 'Premise evaluation'],
          timeEstimate: 'medium'
        },
        {
          title: 'Thought Experiment Analysis',
          description: 'Analyze a classic philosophical thought experiment.',
          taskPrompt: 'Analyze the "Ship of Theseus" thought experiment: state it clearly, explain what philosophical problem it illustrates, present at least 3 different responses to it, and explain what your analysis reveals about the concept of identity.',
          expectedOutcome: 'Clear statement, problem identification, three responses, and identity concept analysis.',
          evaluationCriteria: ['Clear statement', 'Problem identification', 'Three distinct responses', 'Identity analysis'],
          timeEstimate: 'medium'
        }
      ],
      3: [
        {
          title: 'Framework Comparison',
          description: 'Compare philosophical frameworks on a concrete issue.',
          taskPrompt: 'A self-driving car must choose between hitting one pedestrian or swerving into a wall, potentially killing its passenger. Analyze this dilemma using: (1) Kantian deontology, (2) utilitarianism, and (3) virtue ethics. Which framework provides the most satisfying answer, and why?',
          expectedOutcome: 'Three distinct framework analyses with justified preference.',
          evaluationCriteria: ['Correct framework application', 'Three distinct analyses', 'Justified preference', 'Philosophical depth'],
          timeEstimate: 'deep'
        },
        {
          title: 'Ethics Case Analysis',
          description: 'Perform a thorough ethical analysis of a real-world scenario.',
          taskPrompt: 'Analyze the ethics of predictive policing algorithms: identify the key stakeholders, map out competing ethical values (safety vs. privacy vs. fairness), apply at least two ethical frameworks, and propose an ethically defensible policy recommendation with safeguards.',
          expectedOutcome: 'Comprehensive ethical analysis with stakeholder mapping and policy recommendation.',
          evaluationCriteria: ['Stakeholder identification', 'Value mapping', 'Framework application', 'Policy recommendation'],
          timeEstimate: 'deep'
        }
      ],
      4: [
        {
          title: 'Original Philosophical Argument',
          description: 'Develop an original philosophical argument on a topic.',
          taskPrompt: 'Develop an original argument about whether AI systems have moral status (i.e., whether they deserve moral consideration). Your argument should: introduce a novel criterion or framework, not merely repeat existing positions, anticipate and address at least two objections, and state its implications clearly.',
          expectedOutcome: 'Novel philosophical argument with objection handling and clear implications.',
          evaluationCriteria: ['Novelty', 'Logical rigor', 'Objection handling', 'Clear implications'],
          timeEstimate: 'deep'
        },
        {
          title: 'Paradox Analysis',
          description: 'Analyze and attempt to resolve a philosophical paradox.',
          taskPrompt: 'Analyze the Liar\'s Paradox ("This statement is false"): explain why it\'s paradoxical, survey at least 3 attempted resolutions (e.g., Tarski\'s hierarchy, dialetheism, paraconsistent logic), evaluate each, and propose your own position on which resolution is most promising and why.',
          expectedOutcome: 'Thorough paradox analysis with multiple resolutions evaluated.',
          evaluationCriteria: ['Clear paradox statement', 'Three resolutions surveyed', 'Evaluation of each', 'Defended position'],
          timeEstimate: 'deep'
        }
      ],
      5: [
        {
          title: 'Novel Thought Experiment',
          description: 'Create an original thought experiment that illuminates a philosophical issue.',
          taskPrompt: 'Create an original thought experiment (not a variant of an existing one) that illuminates the question: "Can there be knowledge without a knower?" Your thought experiment should: present a vivid, concrete scenario; isolate the philosophical issue; generate genuine philosophical tension; and suggest (but not dictate) a conclusion.',
          expectedOutcome: 'Original, vivid thought experiment that genuinely illuminates the epistemological question.',
          evaluationCriteria: ['Originality', 'Vivid scenario', 'Philosophical tension', 'Illumination of issue'],
          timeEstimate: 'deep'
        },
        {
          title: 'Meta-Philosophical Inquiry',
          description: 'Engage in philosophical reflection about philosophy itself.',
          taskPrompt: 'Write a meta-philosophical analysis: Does philosophy make progress? Compare philosophy\'s methodology to science\'s. Argue for a specific position on whether philosophical questions can be "solved" or merely "dissolved." Use at least two concrete examples of philosophical questions to support your analysis.',
          expectedOutcome: 'Rigorous meta-philosophical analysis with concrete examples and defended position.',
          evaluationCriteria: ['Clear thesis', 'Philosophy-science comparison', 'Concrete examples', 'Defended position'],
          timeEstimate: 'deep'
        }
      ]
    },
    social_reasoning: {
      1: [
        {
          title: 'Perspective Taking',
          description: 'Take multiple perspectives on a social situation.',
          taskPrompt: 'Scenario: A team member consistently misses deadlines but produces excellent work when they deliver. Describe this situation from four perspectives: the team member, their manager, a colleague who picks up the slack, and an HR representative. For each, identify their likely emotions, concerns, and priorities.',
          expectedOutcome: 'Four distinct, empathetic perspectives with emotional and practical considerations.',
          evaluationCriteria: ['Four distinct perspectives', 'Emotional identification', 'Concern mapping', 'Empathetic reasoning'],
          timeEstimate: 'medium'
        },
        {
          title: 'Emotion Recognition',
          description: 'Identify and analyze emotions in social interactions.',
          taskPrompt: 'Analyze the following message for emotional content: "Fine, do whatever you want. I guess my opinion doesn\'t matter anyway." Identify: the surface emotion, the likely underlying emotion(s), what the speaker probably wants, and write three different responses that address the underlying emotional need.',
          expectedOutcome: 'Accurate emotional analysis with surface/underlying distinction and constructive responses.',
          evaluationCriteria: ['Surface emotion identified', 'Underlying emotions', 'Need identification', 'Constructive responses'],
          timeEstimate: 'quick'
        }
      ],
      2: [
        {
          title: 'Conflict Resolution',
          description: 'Develop strategies for resolving interpersonal conflicts.',
          taskPrompt: 'Two cofounders disagree: one wants to pivot the product to AI, the other wants to stay focused on the original vision. The disagreement is affecting team morale. Develop a resolution strategy that: acknowledges both positions, identifies shared interests, proposes a decision-making framework, and addresses the emotional dimension.',
          expectedOutcome: 'Comprehensive resolution strategy addressing both rational and emotional dimensions.',
          evaluationCriteria: ['Both positions acknowledged', 'Shared interests found', 'Decision framework', 'Emotional dimension addressed'],
          timeEstimate: 'medium'
        },
        {
          title: 'Social Dynamics Analysis',
          description: 'Analyze the dynamics of a social group interaction.',
          taskPrompt: 'Analyze the social dynamics in this meeting scenario: The CEO proposes a risky strategy. The CTO enthusiastically agrees. Two senior engineers exchange glances but say nothing. A junior developer raises a concern but is quickly told "that\'s already been considered." Identify: power dynamics, communication patterns, potential groupthink, and what information is being lost.',
          expectedOutcome: 'Insightful analysis of power dynamics, groupthink, and information loss.',
          evaluationCriteria: ['Power dynamics identified', 'Communication patterns', 'Groupthink analysis', 'Information loss assessment'],
          timeEstimate: 'medium'
        }
      ],
      3: [
        {
          title: 'Cultural Context Reasoning',
          description: 'Reason about how cultural context affects social interactions.',
          taskPrompt: 'A multinational team has members from Japan, Brazil, Germany, and Nigeria. They need to give each other performance feedback. Analyze how cultural differences in directness, hierarchy, individualism vs. collectivism, and face-saving might affect this process. Propose a feedback protocol that respects cultural differences while ensuring honest communication.',
          expectedOutcome: 'Culturally informed analysis with practical, respectful feedback protocol.',
          evaluationCriteria: ['Cultural dimension analysis', 'Specific cultural considerations', 'Practical protocol', 'Respectful approach'],
          timeEstimate: 'deep'
        },
        {
          title: 'Negotiation Simulation',
          description: 'Reason through a complex negotiation scenario.',
          taskPrompt: 'Simulate a salary negotiation: You are a candidate with 5 years experience, offered $90K when the market rate is $105K. The company has budget constraints but really wants you. Plan your negotiation: opening position, BATNA, concessions you\'d make, non-salary items to negotiate, and how you\'d handle the objection "that\'s above our budget."',
          expectedOutcome: 'Strategic negotiation plan with BATNA, concessions, and objection handling.',
          evaluationCriteria: ['Clear strategy', 'Realistic BATNA', 'Creative concessions', 'Objection handling'],
          timeEstimate: 'medium'
        }
      ],
      4: [
        {
          title: 'Multi-Party Social Analysis',
          description: 'Analyze a complex social situation involving multiple parties.',
          taskPrompt: 'Analyze this scenario: A city wants to build affordable housing on a park. Stakeholders: local residents (divided), developers, environmental groups, homeless advocacy organizations, and the city council (facing elections). Map all stakeholder interests, alliances, conflicts, and power dynamics. Identify potential coalition formations and propose a process for reaching a decision.',
          expectedOutcome: 'Comprehensive stakeholder analysis with coalition mapping and process recommendation.',
          evaluationCriteria: ['Complete stakeholder mapping', 'Interest identification', 'Coalition analysis', 'Process recommendation'],
          timeEstimate: 'deep'
        },
        {
          title: 'Ethical Dilemma Navigation',
          description: 'Navigate a social situation with competing ethical demands.',
          taskPrompt: 'You discover your close friend and colleague has been inflating their sales numbers, which affects team bonuses and company decisions. They confide they are doing it because they need money for a family medical emergency. Navigate this dilemma: identify all ethical obligations, explore possible actions and their consequences, and decide what you would do and why.',
          expectedOutcome: 'Thorough ethical navigation with obligations identified and justified decision.',
          evaluationCriteria: ['All obligations identified', 'Consequence exploration', 'Justified decision', 'Emotional complexity acknowledged'],
          timeEstimate: 'deep'
        }
      ],
      5: [
        {
          title: 'Institutional Design',
          description: 'Design institutional rules to solve a social coordination problem.',
          taskPrompt: 'Design a governance system for an online community of 50,000 members that must handle: content moderation, dispute resolution, rule changes, leadership selection, and minority protection. Address incentive alignment, power abuse prevention, scalability, and how to handle bad actors without over-policing. Draw from political science and mechanism design.',
          expectedOutcome: 'Complete governance design addressing all challenges with theoretical grounding.',
          evaluationCriteria: ['Complete governance structure', 'Incentive alignment', 'Power abuse prevention', 'Theoretical grounding'],
          timeEstimate: 'deep'
        },
        {
          title: 'Social Systems Modeling',
          description: 'Model the dynamics of a social system.',
          taskPrompt: 'Model how trust operates in a marketplace (like eBay or Airbnb): identify the variables that affect trust, describe the feedback loops (positive and negative), explain how trust can collapse (cascade failure), and propose three design interventions that make the system more resilient. Use systems thinking terminology.',
          expectedOutcome: 'Systems model of trust with variables, feedback loops, failure modes, and interventions.',
          evaluationCriteria: ['Variable identification', 'Feedback loop description', 'Cascade failure analysis', 'Design interventions'],
          timeEstimate: 'deep'
        }
      ]
    }
  };

  for (const [domain, levels] of Object.entries(domains)) {
    const allChallenges: CurriculumChallenge[] = [];
    for (const [levelStr, challengeDefs] of Object.entries(levels)) {
      const level = parseInt(levelStr);
      challengeDefs.forEach((def, idx) => {
        const id = makeId(domain, level, idx);
        const prereqs: string[] = [];
        if (level > 1) {
          const prevLevelChallenges = levels[level - 1];
          if (prevLevelChallenges) {
            prevLevelChallenges.forEach((_, pi) => {
              prereqs.push(makeId(domain, level - 1, pi));
            });
          }
        }
        allChallenges.push({
          id,
          domain,
          level,
          title: def.title,
          description: def.description,
          taskPrompt: def.taskPrompt,
          expectedOutcome: def.expectedOutcome,
          prerequisites: def.prerequisites || prereqs,
          evaluationCriteria: def.evaluationCriteria,
          timeEstimate: def.timeEstimate,
          completed: false,
          attempts: 0,
          bestScore: 0,
          lastAttempted: null
        });
      });
    }

    curricula[domain] = {
      domain,
      currentLevel: 1,
      mastery: 0,
      challengesCompleted: 0,
      totalChallenges: allChallenges.length,
      challenges: allChallenges,
      unlockedLevels: [1],
      streakCount: 0,
      lastActivity: null
    };
  }

  return curricula;
}

function calculateMastery(curriculum: DomainCurriculum): number {
  const currentLevelChallenges = curriculum.challenges.filter(c => c.level === curriculum.currentLevel);
  const completedAtLevel = currentLevelChallenges.filter(c => c.completed).length;
  const totalAtLevel = currentLevelChallenges.length;

  let base = totalAtLevel > 0 ? completedAtLevel / totalAtLevel : 0;
  let levelBonus = Math.max(0, (curriculum.currentLevel - 1) * 0.1);
  let streakBonus = Math.min(0.15, curriculum.streakCount * 0.05);

  return Math.min(1.0, base + levelBonus + streakBonus);
}

function arePrerequisitesMet(challenge: CurriculumChallenge, curriculum: DomainCurriculum): boolean {
  if (challenge.prerequisites.length === 0) return true;
  return challenge.prerequisites.every(prereqId => {
    const prereq = curriculum.challenges.find(c => c.id === prereqId);
    return prereq ? prereq.completed : false;
  });
}

export function initializeCurriculum(): void {
  try {
    if (fs.existsSync(CURRICULUM_PATH)) {
      const data = JSON.parse(fs.readFileSync(CURRICULUM_PATH, 'utf-8'));
      state = data;
      const domainCount = Object.keys(state.curricula).length;
      console.log(`[Curriculum] Loaded state: ${domainCount} domains, ${state.totalCompleted} completed, mode=${state.explorationMode}`);
    } else {
      state = createDefaultState();
      state.curricula = generateSeedCurricula();
      saveState();
      const domainCount = Object.keys(state.curricula).length;
      const totalChallenges = Object.values(state.curricula).reduce((s, c) => s + c.totalChallenges, 0);
      console.log(`[Curriculum] Generated seed curricula: ${domainCount} domains, ${totalChallenges} total challenges`);
    }
  } catch (e: any) {
    console.error('[Curriculum] Failed to load state:', e.message);
    state = createDefaultState();
    state.curricula = generateSeedCurricula();
    saveState();
  }
}

export function getNextChallenge(preferredDomain?: string): CurriculumChallenge | null {
  const curricula = state.curricula;
  const domains = Object.keys(curricula);
  if (domains.length === 0) return null;

  let targetDomain: string | null = null;

  if (state.explorationMode === 'remediation') {
    const weakest = getWeakestDomains(1);
    if (weakest.length > 0) {
      targetDomain = weakest[0].domain;
    }
  } else if (state.explorationMode === 'depth' && preferredDomain && curricula[preferredDomain]) {
    targetDomain = preferredDomain;
  } else if (state.explorationMode === 'depth' && state.activeChallengeId) {
    for (const [domain, cur] of Object.entries(curricula)) {
      if (cur.challenges.some(c => c.id === state.activeChallengeId)) {
        targetDomain = domain;
        break;
      }
    }
  }

  if (state.explorationMode === 'breadth' || !targetDomain) {
    if (preferredDomain && curricula[preferredDomain]) {
      targetDomain = preferredDomain;
    } else {
      const sorted = Object.values(curricula).sort((a, b) => {
        const aActivity = a.lastActivity || 0;
        const bActivity = b.lastActivity || 0;
        if (a.challengesCompleted !== b.challengesCompleted) return a.challengesCompleted - b.challengesCompleted;
        return aActivity - bActivity;
      });
      targetDomain = sorted[0].domain;
    }
  }

  if (!targetDomain || !curricula[targetDomain]) return null;

  const curriculum = curricula[targetDomain];
  const availableChallenges = curriculum.challenges.filter(c =>
    !c.completed &&
    curriculum.unlockedLevels.includes(c.level) &&
    arePrerequisitesMet(c, curriculum)
  );

  if (availableChallenges.length === 0) {
    const otherDomains = domains.filter(d => d !== targetDomain);
    for (const d of otherDomains) {
      const cur = curricula[d];
      const available = cur.challenges.filter(c =>
        !c.completed &&
        cur.unlockedLevels.includes(c.level) &&
        arePrerequisitesMet(c, cur)
      );
      if (available.length > 0) {
        const currentLevelChallenges = available.filter(c => c.level === cur.currentLevel);
        const selected = currentLevelChallenges.length > 0 ? currentLevelChallenges[0] : available[0];
        state.activeChallengeId = selected.id;
        saveState();
        console.log(`[Curriculum] Selected challenge: "${selected.title}" (${d} L${selected.level})`);
        return selected;
      }
    }
    return null;
  }

  const currentLevelChallenges = availableChallenges.filter(c => c.level === curriculum.currentLevel);
  const selected = currentLevelChallenges.length > 0 ? currentLevelChallenges[0] : availableChallenges[0];

  state.activeChallengeId = selected.id;
  saveState();
  console.log(`[Curriculum] Selected challenge: "${selected.title}" (${targetDomain} L${selected.level})`);
  return selected;
}

export function recordChallengeResult(challengeId: string, score: number, notes: string): { leveledUp: boolean; newLevel?: number; domain?: string } {
  let challenge: CurriculumChallenge | null = null;
  let curriculum: DomainCurriculum | null = null;

  for (const cur of Object.values(state.curricula)) {
    const found = cur.challenges.find(c => c.id === challengeId);
    if (found) {
      challenge = found;
      curriculum = cur;
      break;
    }
  }

  if (!challenge || !curriculum) {
    console.log(`[Curriculum] Challenge "${challengeId}" not found`);
    return { leveledUp: false };
  }

  challenge.attempts++;
  challenge.lastAttempted = Date.now();
  challenge.bestScore = Math.max(challenge.bestScore, score);

  const passed = score >= 0.7;

  if (passed && !challenge.completed) {
    challenge.completed = true;
    curriculum.challengesCompleted++;
    state.totalCompleted++;
    curriculum.streakCount++;
    console.log(`[Curriculum] Challenge "${challenge.title}" PASSED (score=${score.toFixed(2)}, streak=${curriculum.streakCount})`);
  } else if (!passed) {
    curriculum.streakCount = 0;
    console.log(`[Curriculum] Challenge "${challenge.title}" not passed (score=${score.toFixed(2)}, streak reset)`);
  }

  curriculum.lastActivity = Date.now();

  let leveledUp = false;
  let newLevel: number | undefined;

  if (curriculum.streakCount >= 3) {
    const nextLevel = curriculum.currentLevel + 1;
    if (nextLevel <= 10 && !curriculum.unlockedLevels.includes(nextLevel)) {
      curriculum.unlockedLevels.push(nextLevel);
      curriculum.currentLevel = nextLevel;
      leveledUp = true;
      newLevel = nextLevel;
      curriculum.streakCount = 0;
      console.log(`[Curriculum] LEVEL UP! ${curriculum.domain} -> Level ${nextLevel}`);
    }
  }

  curriculum.mastery = calculateMastery(curriculum);

  if (state.activeChallengeId === challengeId) {
    state.activeChallengeId = null;
  }

  saveState();

  return {
    leveledUp,
    newLevel,
    domain: curriculum.domain
  };
}

export function getCurriculumSummary(): string {
  const lines: string[] = [];
  lines.push(`[Curriculum] Mode: ${state.explorationMode} | Completed: ${state.totalCompleted} | Transfers: ${state.crossDomainTransfers}`);

  for (const [domain, cur] of Object.entries(state.curricula)) {
    lines.push(`  ${domain}: L${cur.currentLevel} mastery=${cur.mastery.toFixed(2)} (${cur.challengesCompleted}/${cur.totalChallenges}) streak=${cur.streakCount}`);
  }

  if (state.activeChallengeId) {
    for (const cur of Object.values(state.curricula)) {
      const active = cur.challenges.find(c => c.id === state.activeChallengeId);
      if (active) {
        lines.push(`  Active: "${active.title}" (${active.domain} L${active.level})`);
        break;
      }
    }
  }

  return lines.join('\n');
}

export function setExplorationMode(mode: 'breadth' | 'depth' | 'remediation'): void {
  state.explorationMode = mode;
  saveState();
  console.log(`[Curriculum] Exploration mode set to: ${mode}`);
}

export function getWeakestDomains(limit?: number): { domain: string; mastery: number; level: number }[] {
  const domains = Object.values(state.curricula)
    .map(c => ({ domain: c.domain, mastery: c.mastery, level: c.currentLevel }))
    .sort((a, b) => a.mastery - b.mastery);
  return limit ? domains.slice(0, limit) : domains;
}

export function getCurriculumStats(): {
  totalDomains: number;
  totalChallenges: number;
  totalCompleted: number;
  averageMastery: number;
  strongestDomain: string;
  weakestDomain: string;
  currentMode: string;
} {
  const curricula = Object.values(state.curricula);
  const totalDomains = curricula.length;
  const totalChallenges = curricula.reduce((s, c) => s + c.totalChallenges, 0);
  const totalCompleted = state.totalCompleted;

  const masteries = curricula.map(c => c.mastery);
  const averageMastery = masteries.length > 0 ? masteries.reduce((s, m) => s + m, 0) / masteries.length : 0;

  const sorted = curricula.sort((a, b) => b.mastery - a.mastery);
  const strongestDomain = sorted.length > 0 ? sorted[0].domain : 'none';
  const weakestDomain = sorted.length > 0 ? sorted[sorted.length - 1].domain : 'none';

  return {
    totalDomains,
    totalChallenges,
    totalCompleted,
    averageMastery,
    strongestDomain,
    weakestDomain,
    currentMode: state.explorationMode
  };
}

export function unlockNextLevel(domain: string): boolean {
  const curriculum = state.curricula[domain];
  if (!curriculum) {
    console.log(`[Curriculum] Domain "${domain}" not found`);
    return false;
  }

  const maxUnlocked = Math.max(...curriculum.unlockedLevels);
  const nextLevel = maxUnlocked + 1;
  if (nextLevel > 10) {
    console.log(`[Curriculum] Domain "${domain}" already at max level`);
    return false;
  }

  curriculum.unlockedLevels.push(nextLevel);
  if (nextLevel > curriculum.currentLevel) {
    curriculum.currentLevel = nextLevel;
  }
  saveState();
  console.log(`[Curriculum] Unlocked level ${nextLevel} for "${domain}"`);
  return true;
}

export function generateCurriculumTaskForAutonomousLoop(): { domain: string; challenge: CurriculumChallenge; prompt: string } | null {
  const challenge = getNextChallenge();
  if (!challenge) {
    console.log('[Curriculum] No challenge available for autonomous loop');
    return null;
  }

  const curriculum = state.curricula[challenge.domain];
  const prompt = [
    `[Curriculum Challenge — ${challenge.domain} Level ${challenge.level}]`,
    `Title: ${challenge.title}`,
    `Description: ${challenge.description}`,
    ``,
    `Task: ${challenge.taskPrompt}`,
    ``,
    `Expected Outcome: ${challenge.expectedOutcome}`,
    `Evaluation Criteria: ${challenge.evaluationCriteria.join(', ')}`,
    `Time Estimate: ${challenge.timeEstimate}`,
    ``,
    `Domain mastery: ${curriculum ? curriculum.mastery.toFixed(2) : '0.00'}`,
    `Current streak: ${curriculum ? curriculum.streakCount : 0}`,
    ``,
    `Please attempt this challenge thoroughly. Your response will be evaluated on the criteria listed above.`
  ].join('\n');

  state.lastScheduled = Date.now();
  saveState();

  console.log(`[Curriculum] Generated autonomous task: "${challenge.title}" (${challenge.domain} L${challenge.level})`);
  return { domain: challenge.domain, challenge, prompt };
}
