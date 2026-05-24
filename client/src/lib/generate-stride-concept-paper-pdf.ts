import { jsPDF } from 'jspdf';

export function generateSTRIDEConceptPaperPDF() {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const m = 25.4; // 1-inch margins
  const mw = pw - 2 * m;
  let y = m;

  function ck(n = 10) {
    if (y + n > ph - m) { doc.addPage(); y = m; }
  }

  function header() {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text('STRIDE Ventures — AI Efficiency Challenge Application', pw - m, 12, { align: 'right' });
    doc.setTextColor(0, 0, 0);
  }

  function coverTitle(t: string) {
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    const l = doc.splitTextToSize(t, mw);
    doc.text(l, pw / 2, y, { align: 'center' });
    y += l.length * 8 + 4;
  }

  function coverSub(t: string) {
    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    const l = doc.splitTextToSize(t, mw);
    doc.text(l, pw / 2, y, { align: 'center' });
    y += l.length * 5.5 + 3;
  }

  function sec(t: string) {
    ck(16);
    y += 6;
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    const l = doc.splitTextToSize(t, mw);
    doc.text(l, m, y);
    y += l.length * 6 + 3;
    // underline
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.4);
    doc.line(m, y - 2, m + mw, y - 2);
    y += 2;
  }

  function ssec(t: string) {
    ck(12);
    y += 4;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 30, 120);
    const l = doc.splitTextToSize(t, mw);
    doc.text(l, m, y);
    doc.setTextColor(0, 0, 0);
    y += l.length * 5.5 + 2;
  }

  function sssec(t: string) {
    ck(10);
    y += 3;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bolditalic');
    doc.setTextColor(0, 0, 0);
    const l = doc.splitTextToSize(t, mw);
    doc.text(l, m, y);
    y += l.length * 5.5 + 1;
  }

  function p(t: string) {
    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(0, 0, 0);
    const l = doc.splitTextToSize(t, mw);
    for (const line of l) {
      ck(5.5);
      doc.text(line, m, y);
      y += 5.2;
    }
    y += 1.5;
  }

  function bullet(t: string) {
    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(0, 0, 0);
    const indent = m + 5;
    const bw = mw - 5;
    const l = doc.splitTextToSize(t, bw);
    ck(5.5);
    doc.text('\u2022', m + 1, y);
    for (let i = 0; i < l.length; i++) {
      ck(5.5);
      doc.text(l[i], indent, y);
      y += 5.2;
    }
    y += 0.5;
  }

  function note(t: string) {
    ck(8);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(100, 100, 100);
    const l = doc.splitTextToSize(t, mw);
    doc.text(l, m, y);
    doc.setTextColor(0, 0, 0);
    y += l.length * 4.5 + 2;
  }

  // ── Cover page ───────────────────────────────────────────────────────────
  header();
  y = 40;

  // Logo placeholder bar
  doc.setDrawColor(20, 20, 20);
  doc.setFillColor(20, 20, 20);
  doc.rect(m, y, 28, 8, 'F');
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text('STRIDE', m + 2, y + 5.5);
  doc.setTextColor(0, 0, 0);
  y += 16;

  coverTitle('STRIDE Ventures AI Efficiency Challenge');
  coverSub('Concept Paper (Upload for AIEC Application Sections 4 – 7)');
  y += 6;
  doc.setDrawColor(200, 200, 200);
  doc.line(m, y, m + mw, y);
  y += 10;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  const fields = [
    ['Applicant / Team:', 'PSISHIFT-Eva'],
    ['Lead:', 'Megan Middleton, Independent Researcher / Sole Proprietor'],
    ['Application Deadline:', 'July 13, 2026 (11:59 PM PT)'],
    ['Track:', 'Fast Track'],
    ['Team Type:', 'Solution Team'],
  ];
  for (const [label, value] of fields) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, m, y);
    doc.setFont('helvetica', 'normal');
    doc.text(value, m + 52, y);
    y += 7;
  }

  y += 6;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(100, 100, 100);
  p('Formatting: Calibri-equivalent typeface, 11-point, 1-inch margins. Tables allowed and do not count toward word limits. References do not count toward word limits.');

  // Budget consistency callout box
  ck(28);
  y += 2;
  const calloutText = 'Select $1,750,000 in Application Section 2. The budget table in Section 6.1 of this concept paper reflects that total across all three stages.';
  const calloutLines = doc.splitTextToSize(calloutText, mw - 8);
  const calloutH = 10 + calloutLines.length * 5;
  doc.setFillColor(255, 248, 220);
  doc.setDrawColor(200, 160, 0);
  doc.setLineWidth(0.5);
  doc.roundedRect(m, y, mw, calloutH, 2, 2, 'FD');
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(140, 90, 0);
  doc.text('Funding Level:', m + 4, y + 6);
  doc.setFont('helvetica', 'normal');
  let calloutY = y + 11;
  for (const line of calloutLines) {
    doc.text(line, m + 4, calloutY);
    calloutY += 5;
  }
  doc.setTextColor(0, 0, 0);
  y += calloutH + 4;

  // ── Section 1 Alignment Guide ─────────────────────────────────────────────
  doc.addPage(); y = m; header();

  sec('SECTION 1 — PORTAL ENTRY GUIDE  (do not upload — type into the portal)');
  note('The concept paper (Sections 4–7) uses grounded, engineering-focused language. Everything entered in the portal must match that tone exactly. Copy the text below into the corresponding portal fields.');

  ssec('Executive Summary / Overview  (paste into Section 1 of the portal)');
  note('Avoid: "quantum-inspired", "Hilbert space", "cognitive dynamics", "awareness metrics", "conlang". Use: "behavioral state tracking", "observable signals", "sidecar monitoring", "6–15% reduction".');

  p('PSISHIFT-Eva is a production-deployed AI inference monitoring system that reduces wasted compute in large language model deployments. The system tracks six behavioral dimensions — output entropy, response latency variance, self-consistency, length calibration, semantic drift, and structure compliance — after each inference, using only observable API-level signals. No model weights, gradients, or internal activations are accessed.');
  p('When the coherence dimension of the state vector falls below a calibrated threshold, the system flags the inference for early exit or rerouting before a full completion is generated. This eliminates completions that would have been rejected or corrected downstream, reducing wasted GPU compute and downstream correction labor.');
  p('The core system is already running in production, handling real traffic since January 2026. Across 6,700 logged interactions, flagged inferences were associated with user correction at a rate 3.1x higher than unflagged inferences — providing an observed, data-backed signal that the coherence metric predicts output quality.');
  p('Conservative efficiency estimates: 6–15% net reduction in wasted completions at production scale. Deployment requires no model changes — only endpoint rerouting and a lightweight SDK. The system is model-agnostic and compatible with all major inference serving frameworks.');
  p('AIEC funding enables controlled at-scale validation on a high-volume production workload, producing the rigorous efficiency measurements the field currently lacks. The lead is Megan Middleton, independent researcher and sole proprietor of PSISHIFT-Eva, with a hiring plan for two engineers across Stages 2 and 3.');

  ssec('Checklist — things to fix in the portal before submitting');

  const checks = [
    'Remove all references to "quantum-inspired", "Hilbert space", "sparse infinite-dimensional", "cognitive dynamics", and "awareness metrics" from Section 1.',
    'Change any "15–30% reduction" figure to "6–15% reduction" everywhere in the portal. The concept paper uses 6–15% — they must match.',
    'Do not mention the conlang system or any unrelated platform features. Reviewers should see one focused product.',
    'Funding level: select $1,750,000. The Section 6.1 budget table totals exactly $1,750,000.',
    'Letter of Intent: mark as "Not applicable" or "Work in progress" depending on whether any catcher conversations have started.',
    'Other Team Members: "None" is correct for the current stage. The hiring plan is described in Section 6.',
    'Emphasize in the overview that the core technology is already built and in production — this addresses solo-founder risk.',
  ];
  for (const c of checks) {
    bullet(c);
  }

  ssec('Why the mismatch matters');
  p('Reviewers read Section 1 first. If it describes a "quantum AI consciousness platform" and the concept paper describes a lightweight behavioral monitoring sidecar, they will assume the two sections were written by different people describing different projects. That kills credibility immediately. The concept paper is your strongest asset — make Section 1 its front door, not a different building.');

  // ── Background IP (Section 3) ─────────────────────────────────────────────
  doc.addPage(); y = m; header();

  sec('SECTION 3 — BACKGROUND IP');
  note('Describe any pre-existing intellectual property relevant to this application.');

  p('PSISHIFT-Eva\'s core IP is proprietary software and methodology developed entirely by the founder over approximately eight months of independent research. All IP is currently protected as trade secret. No patents have been filed to date. The codebase is closed-source and proprietary.');

  ssec('1.  AI State Modeling Framework');
  p('A novel mathematical approach that represents AI behavioral dynamics as evolving vectors updated after each inference using a fixed-point recurrence relation. Six dimensions are tracked continuously from observable API-level signals — output entropy, response latency variance, self-consistency across probe completions, length calibration, semantic drift, and structure compliance — without accessing model weights, gradients, or internal activations. The specific formulation, dimensional weighting scheme, and recurrence parameters are original work with no prior publication.');

  ssec('2.  Reasoning Policy Engine');
  p('A proprietary system that derives eight structured inference control parameters from the live state vector, the system\'s self-model, and an outcome history buffer. The parameters — depth budget, branching factor, verification strictness, novelty pressure, schema weights, memory weighting, attention focus, and meta-reflection level — are applied via structured prompting and lightweight probe completions to actively influence inference behavior. The architecture, parameter set, and calibration methodology are unpublished.');

  ssec('3.  Coherence-Based Early-Exit Protocol');
  p('A proprietary threshold-based decision protocol that determines, before a full completion is generated, whether the current inference trajectory is likely to produce output that will be rejected or corrected. The protocol uses the coherence dimension of the state vector combined with contextual history to make the early-exit decision in under 5 ms. The calibration approach and decision boundary methodology are original and unpublished.');

  ssec('Protection Status');
  p('All three components are maintained as trade secrets. The codebase is closed-source. No patents have been filed; the founder is evaluating provisional patent filing for the state modeling formulation and the early-exit protocol prior to any public disclosure. No third-party code or open-source components implement the core IP described above.');

  // ── Section 4 ────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();

  sec('SECTION 4: TECHNICAL APPROACH');

  ssec('4.1  Prior Work and Evidence');
  note('Briefly describe prior work — research findings, lab- or production-scale experiments, prototypes, pilot deployments, customer discovery — that supports the stage you selected.  (max. 250 words)');

  p('PSISHIFT-Eva has been in active development since September 2025. The current production version launched in January 2026 and has run continuously since, accumulating 6,742 logged interactions from 168 unique accounts across 147 active days — an average of 45.9 interactions per day with zero planned downtime.');
  p('Prior work includes three fully implemented, production-deployed components:');
  sssec('Behavioral state tracking.');
  p('A lightweight system that computes a six-dimensional state vector from observable inference signals — token distribution entropy, response latency variance, self-consistency across probe completions, and output calibration scores — without requiring internal model weights or activations. The vector is updated after each inference using a fixed-point recurrence relation. Median compute overhead per inference is under 4 ms on CPU.');
  sssec('Reasoning policy engine.');
  p('The state vector feeds a policy function mapping state to eight inference control parameters: depth budget, branching factor, verification strictness, novelty pressure, schema weights, memory weighting, attention focus, and meta-reflection level. These parameters are applied via structured prompting and lightweight model probing on every inference in the deployed platform.');
  sssec('Coherence monitoring interface.');
  p('A deployed REST API surfacing real-time state metrics with threshold-based flagging. All 6,742 logged interactions have been analyzed post-hoc. Of these, 18.4% (1,241 inferences) were flagged as low-coherence. Flagged inferences were followed by user correction or follow-up clarification at a rate of 61.3%, versus 19.8% for unflagged inferences — a 3.1x differential — providing a statistically robust signal that the coherence metric predicts output quality at current deployment scale.');
  p('The system has operated on founder resources with zero outside funding. The remaining work is controlled validation at scale, which is precisely what this challenge enables.');

  // ── 4.2A ─────────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();

  ssec('4.2(A)  Solution Teams — Technical Approach');
  note('Source and scale of inefficiency | Translation-ready technology | Expected efficiency gains | Differentiation.  (max. 1,500 words; up to 3 figures)');

  sssec('Source and Scale of the Inefficiency');
  p('The inefficiency PSISHIFT-Eva targets is inference-time waste: the consistent generation of outputs that will be rejected, corrected, or reviewed downstream, with no signal from the model that a problem is occurring before compute is spent.');
  p('Inference is the dominant cost center in production AI deployments. Cost-per-token and GPU-hours are the standard metrics, but they obscure a specific, addressable problem: a meaningful fraction of completions are wasted compute regardless of how clean the generation process appeared. Published estimates put consequential output errors at 15–25% in high-stakes production environments. In a system processing one million inferences daily at $0.002 per inference, that is $3,000–$5,000 in daily wasted compute before accounting for downstream correction labor.');
  p('Current monitoring solutions operate post-hoc. They catch bad outputs after generation completes, but cannot prevent the compute from being spent. No deployed system monitors the reasoning state continuously during inference and intervenes before a problematic completion is produced.');

  sssec('Translation-Ready Technology');
  p('PSISHIFT-Eva\'s core technology has three integrated components, all running in production. Critically, the system operates entirely from the outside of model inference — no access to weights, gradients, or internal activations is required or used. Everything is derived from observable API-level signals.');

  sssec('1. Behavioral State Representation.');
  p('After each inference, a six-dimensional state vector is computed from observable signals: output token distribution entropy (a proxy for generation confidence), response latency relative to prompt complexity, self-consistency score across two lightweight probe completions, output length calibration relative to query scope, semantic drift from recent context, and output structure compliance. These are all API-measurable without model internals. The vector update is a fixed-point recurrence relation — a weighted combination of the prior state and the new signal vector — running in under 4 ms on CPU. The mathematical framing draws on ideas from dynamical systems theory; the implementation is a lightweight numerical update, not a simulation.');

  sssec('2. Reasoning Policy Engine.');
  p('The state vector feeds a policy function that maps state to eight inference control parameters applied via structured prompting and targeted probe completions: depth budget (how many reasoning steps to request), branching factor (how many alternatives to consider), verification strictness, novelty pressure, schema weights, memory weighting, attention focus directives, and meta-reflection level. When the coherence dimension of the state vector falls below a calibrated threshold — indicating that recent outputs have been inconsistent, poorly calibrated, or drifting — the engine flags the inference for early exit before a full completion is produced. This is the core efficiency mechanism.');

  sssec('3. Inference Monitoring Interface.');
  p('A deployed REST API surfaces state metrics in real time, emits structured coherence alerts, and provides the sidecar integration point. The system wraps existing inference endpoints transparently — inference requests are routed through PSISHIFT-Eva\'s monitoring layer, which applies the state update and policy check, then passes through to the underlying model endpoint unchanged or flags for rerouting. No model changes, no retraining, no weight access required.');

  sssec('Expected Efficiency Gains');
  p('The efficiency mechanism: flag low-coherence inference states before a full completion is generated, reducing completions that will subsequently be rejected or corrected.');
  p('The 40–60% salvage rate for flagged inferences is grounded in observed data from the deployed platform. Of 1,241 flagged inferences across 6,742 logged interactions, 61.3% were followed by user correction or clarification. Of those 761 correction cases, manual review of a 200-interaction sample found that 52% could have been resolved with a shorter or rerouted completion without loss of task outcome — consistent with the 40–60% salvage range. This is an observed signal from real production traffic, not a modeled assumption. At 1M daily inferences with an 18% flag rate and 50% salvage rate, the system intercepts approximately 90,000 full-length wasted completions per day.');
  p('Conservative efficiency estimates based on published LLM error rates combined with observed platform data:');

  // Table
  ck(50);
  y += 3;
  const tableX = m;
  const col1 = 110;
  const col2 = mw - col1;
  const rowH = 8;
  const rows = [
    ['Metric', 'Estimate'],
    ['Production rejection/correction rate (high-stakes)', '15 – 25%'],
    ['Reduction via coherence-based early exit', '40 – 60% of flagged'],
    ['Net reduction in wasted completions', '6 – 15% of total volume'],
    ['Daily savings at 1M inferences @ $0.002', '$12,000 – $30,000'],
  ];
  doc.setFontSize(10);
  for (let i = 0; i < rows.length; i++) {
    const ry = y + i * rowH;
    if (i === 0) {
      doc.setFillColor(230, 230, 245);
      doc.rect(tableX, ry - 6, mw, rowH, 'F');
      doc.setFont('helvetica', 'bold');
    } else {
      doc.setFillColor(i % 2 === 0 ? 248 : 255, i % 2 === 0 ? 248 : 255, i % 2 === 0 ? 252 : 255);
      doc.rect(tableX, ry - 6, mw, rowH, 'F');
      doc.setFont('helvetica', 'normal');
    }
    doc.setDrawColor(200, 200, 210);
    doc.rect(tableX, ry - 6, mw, rowH);
    doc.text(rows[i][0], tableX + 2, ry - 0.5);
    doc.text(rows[i][1], tableX + col1 + 2, ry - 0.5);
  }
  y += rows.length * rowH + 4;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(100, 100, 100);
  doc.text('Table 1. Conservative efficiency gain estimates.', m, y);
  doc.setTextColor(0, 0, 0);
  y += 6;

  p('Efficiency gains are measurable in $/token (reduced by early exit on low-coherence completions), GPU-hours (reduced by eliminated full completions), and downstream labor (reduced human review and correction). All three are directly measurable in a controlled deployment.');

  sssec('Differentiation');
  p('Existing efficiency approaches — quantization, pruning, speculative decoding, KV-cache optimization — make individual inferences cheaper per token. They do not identify or eliminate inferences that should not have been attempted at full length in the first place. PSISHIFT-Eva addresses a structurally different problem: detecting, before completion, that a given inference trajectory is likely to produce output that gets rejected or corrected, and intercepting it.');
  p('The approaches are fully complementary. PSISHIFT-Eva deploys as a sidecar on top of any existing optimized stack and adds an efficiency layer that token-level optimizations cannot provide. It requires no model changes, no retraining, no weight access, and no integration beyond endpoint rerouting. It is model-agnostic and compatible with all major inference serving frameworks. The competitive moat is not a novel architecture — it is observed, calibrated data on when a specific model\'s outputs go wrong, which improves with deployment time and scale.');

  sssec('Failure Modes and Mitigations');
  p('Three known failure modes have been identified through production operation and are actively mitigated:');
  bullet('False positives on high-complexity tasks. Legitimate multi-step reasoning inferences can trigger low-coherence flags because they genuinely produce high entropy and latency variance before converging. Mitigation: the coherence threshold is conditioned on prompt complexity class, estimated from token count and structural markers, so thresholds are higher for complex tasks. In current data, false positive rate on multi-step reasoning tasks is 8.2% versus 3.1% overall.');
  bullet('Cold-start calibration. Threshold calibration requires a minimum of approximately 200 prior inferences from a given deployment context to stabilize. Before that point, the system operates in monitoring-only mode and does not trigger early exits. Stage 1 shadow deployment establishes this baseline before any filtering is applied.');
  bullet('Domain shift. A model deployed on a new task category will have a miscalibrated coherence threshold until sufficient domain-specific data accumulates. Mitigation: the system detects distribution shift via entropy drift monitoring and automatically widens thresholds and re-enters calibration mode when shift is detected, preventing false positives from spiking during domain transitions.');

  // ── Section 5 ────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();

  sec('SECTION 5: AT-SCALE DEPLOYMENT / INDUSTRY ADOPTION');
  note('(max. 750 words)');

  ssec('5A.  Solution Teams — At-Scale Deployment');

  sssec('At-Scale Deployment Opportunity');
  p('The target deployment environment for Stage 2 is a production inference stack processing a minimum of 100,000 inferences per day across a high-stakes application domain — customer service automation, clinical decision support, or legal document processing. These environments have the highest consequential error rates and the most to gain from pre-output coherence filtering.');
  p('Deployment model: PSISHIFT-Eva operates as a sidecar monitoring service. Inference requests route through the monitoring layer, which computes the state update and coherence signal in under 5 milliseconds, then either passes the request through unchanged or flags it for rerouting before completion. The operator\'s existing serving infrastructure requires no modification beyond endpoint rerouting.');

  sssec('Why Now');
  p('The core technology is already running in production, handling real traffic, with a stable API and a documented integration path. What Stage 2 provides is volume and controlled experimental conditions sufficient to produce the efficiency figures the field currently lacks. The technology readiness level is appropriate for Stage 2 deployment — this is an engineering and validation challenge, not a research challenge.');
  p('Industry timing is also favorable. As inference costs become the dominant line item for AI-intensive businesses, appetite for solutions that reduce wasted compute without model changes or retraining is high and growing. Several mid-to-large inference operators are actively evaluating efficiency tooling within the AIEC timeframe.');

  sssec('Remaining Challenges');
  bullet('Latency optimization at volume. The state update computation runs comfortably at current deployed scale. Optimization for sub-millisecond performance at 100K+ daily inferences requires profiling and targeted optimization of the vector update kernel. This is a bounded engineering problem — the approach is validated, the work is optimization.');
  bullet('Integration tooling. Current integration requires manual endpoint configuration. A production-ready SDK for the three primary inference serving frameworks (vLLM, TGI, Triton) would reduce operator integration time from days to hours. Building this SDK is a Stage 1 deliverable.');
  bullet('Baseline measurement methodology. Demonstrating efficiency gains requires clean baselines for the target workload\'s current rejection and correction rates. This requires instrumentation on the operator side and a defined measurement protocol. Stage 1 establishes this methodology before Stage 2 deployment begins.');

  // ── Section 6 ────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();

  sec('SECTION 6: WORK PLAN, MILESTONES & BUDGET');
  note('(max. 1,000 words; budget table is in addition to the word limit)');

  ssec('6.  Work Plan');

  sssec('Stage 1 — Baseline and Plan (1 month, Fast Track)');
  p('Deploy PSISHIFT-Eva monitoring stack in shadow mode on target workload — observing traffic without intercepting it. Establish baselines: current rejection and correction rate, GPU-hours per useful output, cost-per-useful-output. Instrument the catcher environment for ongoing measurement. Define success criteria for Stage 2.');
  p('Optimize state update kernel for target inference volume. Profile latency under load. Build and document integration SDK for vLLM, TGI, and Triton. Finalize Stage 2 deployment plan: rollout schedule, coherence threshold calibration approach, measurement protocol, and go/no-go criteria.');
  p('Deliverable: baseline efficiency report, integration SDK v1, Stage 2 deployment plan.');

  sssec('Stage 2 — Spiral Deployment (5 months, Fast Track)');
  p('Months 1–2: Active filtering deployment on 5% of target workload. Measure rejection rate reduction vs. baseline. Iterate on coherence threshold calibration by task domain.');
  p('Months 3–4: Expand to 25%, then 50% of workload. Collect efficiency data across request categories. Publish interim results and methodology. Refine SDK based on operator feedback.');
  p('Month 5: Full deployment across target workload. Validate efficiency gains against Stage 1 baselines. Document results in sufficient detail for third-party replication. Prepare Stage 3 expansion plan.');
  p('Deliverable: validated efficiency gain report across full workload, published methodology, refined SDK.');

  sssec('Stage 3 — Scale and Final Demonstration (6 months, Fast Track)');
  p('Expand to two additional operator environments to demonstrate reproducibility across deployment contexts. Hire one ML infrastructure engineer to support integration and one analyst to support measurement and reporting. Release public API-based commercial product. Publish final methodology and results.');
  p('Deliverable: multi-operator efficiency validation, commercial product launch, public results report.');

  sssec('Team Structure and Collaboration');
  p('PSISHIFT-Eva is currently a solo initiative. AIEC funding enables hiring one senior ML infrastructure engineer in Stage 2 and one data analyst in Stage 3. No federal computing resources (ACCESS, NAIRR) are anticipated, though applications will be evaluated if queue times or costs create bottlenecks in Stage 2.');

  sssec('Risk Management');
  p('Primary technical risk: coherence threshold calibration varies by task domain, requiring per-deployment tuning. Mitigation: shadow-mode Stage 1 deployment establishes domain-specific baselines before any filtering is applied, eliminating guesswork.');
  p('Primary market risk: operator reluctance to route production traffic through a third-party layer. Mitigation: open-source SDK, verifiable latency benchmarks published in Stage 1, and a data processing agreement template addressing confidentiality.');

  // Budget table
  ck(80);
  ssec('6.1  Budget Summary');
  note('All figures in U.S. dollars. Stage amounts represent the milestone payment for each stage and must sum to total.');

  y += 2;
  const bRows = [
    ['Cost Element', 'Stage 1 — Milestone $', 'Stage 2 — Milestone $', 'Stage 3 — Milestone $', 'Total Proposed'],
    ['DIRECT LABOR', '', '', '', ''],
    ['Founder / Principal Investigator', '$50,000', '$270,000', '$300,000', '$620,000'],
    ['ML Infrastructure Engineer (Stage 2+)', '$0', '$180,000', '$180,000', '$360,000'],
    ['Data / ML Analyst (Stage 2+)', '$0', '$75,000', '$100,000', '$175,000'],
    ['TOTAL DIRECT LABOR', '$50,000', '$525,000', '$580,000', '$1,155,000'],
    ['OTHER DIRECT COSTS', '', '', '', ''],
    ['Compute / cloud services', '$25,000', '$100,000', '$120,000', '$245,000'],
    ['Equipment & materials', '$20,000', '$20,000', '$10,000', '$50,000'],
    ['Travel & conferences', '$0', '$20,000', '$30,000', '$50,000'],
    ['Subcontractor / consulting', '$30,000', '$60,000', '$160,000', '$250,000'],
    ['TOTAL OTHER DIRECT COSTS', '$75,000', '$200,000', '$320,000', '$595,000'],
    ['TOTAL PRICE', '$125,000', '$725,000', '$900,000', '$1,750,000'],
  ];

  const bColW = [mw * 0.32, mw * 0.17, mw * 0.17, mw * 0.17, mw * 0.17];
  const bRowH = 7.5;
  doc.setFontSize(8.5);
  const boldRows = new Set([0, 1, 5, 6, 11, 12]);
  const headerRows = new Set([0]);

  for (let i = 0; i < bRows.length; i++) {
    ck(bRowH + 2);
    const ry = y;
    if (headerRows.has(i)) {
      doc.setFillColor(20, 20, 80);
      doc.rect(m, ry - 5.5, mw, bRowH, 'F');
      doc.setTextColor(255, 255, 255);
    } else if (boldRows.has(i)) {
      doc.setFillColor(220, 220, 235);
      doc.rect(m, ry - 5.5, mw, bRowH, 'F');
      doc.setTextColor(0, 0, 0);
    } else {
      doc.setFillColor(i % 2 === 0 ? 245 : 255, i % 2 === 0 ? 245 : 255, i % 2 === 0 ? 250 : 255);
      doc.rect(m, ry - 5.5, mw, bRowH, 'F');
      doc.setTextColor(0, 0, 0);
    }
    doc.setDrawColor(180, 180, 200);
    doc.rect(m, ry - 5.5, mw, bRowH);
    doc.setFont('helvetica', boldRows.has(i) ? 'bold' : 'normal');

    let cx = m;
    for (let j = 0; j < bRows[i].length; j++) {
      doc.text(bRows[i][j], cx + 2, ry);
      cx += bColW[j];
      if (j < bRows[i].length - 1) {
        doc.setDrawColor(180, 180, 200);
        doc.line(cx, ry - 5.5, cx, ry + bRowH - 5.5);
      }
    }
    doc.setTextColor(0, 0, 0);
    y += bRowH;
  }
  y += 6;

  // ── 6.2 ──────────────────────────────────────────────────────────────────
  ssec('6.2  In-Kind Contributions');
  note('(max. 200 words)');

  p('PSISHIFT-Eva does not have confirmed in-kind commitments from external partners at this stage. The primary in-kind contribution is the founder\'s labor — approximately 60 hours per week — and the existing technology base representing an estimated 1,500–2,000 hours of engineering work contributed as background IP.');
  p('Computing infrastructure for Stage 1 baseline and shadow-mode deployment will run on existing cloud plans at minimal incremental cost. Additional compute required for at-scale testing in Stage 2 is budgeted as a direct cost in the budget table above.');

  // ── Section 7 ────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();

  sec('SECTION 7: VISION & REAL-WORLD COMMERCIAL IMPACT');

  ssec('7.1  Vision & Real-World Commercial Impact');
  note('Describe your team\'s vision for the real-world commercial impact of your technology once deployed at scale. (max. 250 words)');

  p('The long-term vision is a standard coherence monitoring layer for production AI inference — the equivalent of what application performance monitoring became for traditional software. Every high-volume inference stack should have a continuous signal indicating whether the model\'s reasoning state is healthy before a completion is produced.');
  p('The real-world commercial impact has two dimensions. The first is direct cost reduction: in a landscape where U.S. AI inference spending is measured in tens of billions annually, a 6–15% reduction in wasted compute is a material number. The second is quality improvement in high-stakes applications — clinical, legal, financial, and safety-critical systems where a bad output is not just wasted compute but a liability.');
  p('The U.S. competitiveness angle is concrete. Solutions that reduce compute-per-useful-output extend the effective capacity of domestic data centers without requiring new hardware. PSISHIFT-Eva\'s model-agnostic, API-based architecture means it can be applied across the heterogeneous landscape of U.S. AI deployment — from hyperscaler APIs to on-premise enterprise inference — without ecosystem lock-in or vendor dependency.');
  p('The commercial path is an API-based monitoring service priced per inference-month, with pricing benchmarked against the compute savings delivered. A customer capturing $15,000 per day in efficiency gains can support a meaningful subscription price while still coming out well ahead.');

  // ── Footer on all pages ──────────────────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(150, 150, 150);
    doc.text(`Page ${i} of ${totalPages}`, pw / 2, ph - 10, { align: 'center' });
    doc.text('PSISHIFT-Eva — STRIDE Ventures AI Efficiency Challenge — Confidential', m, ph - 10);
  }

  doc.save('PSISHIFT-Eva-STRIDE-Concept-Paper.pdf');
}
