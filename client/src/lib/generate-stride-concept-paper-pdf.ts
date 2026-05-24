import { jsPDF } from 'jspdf';

export function generateSTRIDEConceptPaperPDF() {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const m = 25.4;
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

  function sec(t: string) {
    ck(16);
    y += 6;
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    const l = doc.splitTextToSize(t, mw);
    doc.text(l, m, y);
    y += l.length * 6 + 3;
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

  // ── Cover page ────────────────────────────────────────────────────────────
  header();
  y = 40;

  doc.setDrawColor(20, 20, 20);
  doc.setFillColor(20, 20, 20);
  doc.rect(m, y, 28, 8, 'F');
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text('STRIDE', m + 2, y + 5.5);
  doc.setTextColor(0, 0, 0);
  y += 16;

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  const titleLines = doc.splitTextToSize('STRIDE Ventures AI Efficiency Challenge', mw);
  doc.text(titleLines, pw / 2, y, { align: 'center' });
  y += titleLines.length * 8 + 4;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  const subLines = doc.splitTextToSize('Concept Paper (Upload for AIEC Application Sections 4 – 7)', mw);
  doc.text(subLines, pw / 2, y, { align: 'center' });
  y += subLines.length * 5.5 + 6;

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
    ['Team Type:', 'Benchmarking Team'],
    ['Funding Level:', '$1,750,000'],
  ];
  for (const [label, value] of fields) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, m, y);
    doc.setFont('helvetica', 'normal');
    doc.text(value, m + 52, y);
    y += 7;
  }

  y += 4;
  const calloutText = 'Funding level selected in Application Section 2: $1,750,000. The budget table in Section 6.1 of this concept paper reflects that total across all three stages.';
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
  y += calloutH + 6;

  doc.setFontSize(9);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(100, 100, 100);
  const fmtLines = doc.splitTextToSize('Formatting: 11-point, 1-inch margins, letter paper. Tables do not count toward word limits. References do not count toward word limits.', mw);
  doc.text(fmtLines, m, y);
  doc.setTextColor(0, 0, 0);
  y += fmtLines.length * 4.5 + 2;

  // ── Section 4 ─────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();

  sec('SECTION 4: TECHNICAL APPROACH');

  ssec('4.1  Prior Work and Evidence');
  note('Briefly describe prior work that supports the stage selected. (max. 250 words)');

  p('The central asset of this application is a dataset that does not exist anywhere else: 6,742 real production LLM interactions with ground-truth correction labels derived from observed user behavior, collected over 147 continuous days of operation from 168 unique accounts. Each record includes six behavioral dimension values computed at inference time — output entropy, latency variance, self-consistency, length calibration, semantic drift, and structure compliance — paired with a binary correction/no-correction label indicating whether the user corrected or re-requested the output. No publicly available dataset has this combination of production provenance, behavioral instrumentation, and correction-signal labeling.');
  p('This dataset is not a byproduct of the project — it is the evidence base that makes the benchmark credible. Its existence at the start of the challenge means Stage 1 validation is grounded in real data from day one, not a design exercise waiting for data collection to begin.');
  p('Three additional components have been produced and validated against this dataset:');

  sssec('Behavioral state measurement pipeline.');
  p('A system computing a six-dimensional inference quality vector from observable API-level signals without accessing model weights or internals. Median measurement overhead is under 4 ms on CPU. Validated against all 6,742 interactions.');

  sssec('Coherence threshold validation.');
  p('Inferences flagged as low-coherence were followed by user correction at a rate of 61.3% versus 19.8% for unflagged inferences — a 3.1x differential across 1,241 flagged and 5,501 unflagged interactions — establishing that the six dimensions jointly predict real output quality outcomes in production.');

  sssec('Waste Rate estimation methodology.');
  p('A documented protocol for computing deployment-level Waste Rate from correction signals, stress-tested against live production data. This is the core measurement protocol ICEB standardizes.');

  // ── 4.2B ──────────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();

  ssec('4.2(B)  Benchmarking Team — Technical Approach');
  note('Gap in current benchmarking landscape | Benchmark design | Validation methodology | Expected adoption. (max. 1,500 words; up to 3 figures)');

  sssec('The Core Differentiator: A Dataset That Does Not Exist Elsewhere');
  p('Most benchmark proposals begin with a methodology and then describe how data will be collected. This one begins with the data already in hand. PSISHIFT-Eva enters Stage 1 with 6,742 production-labeled inference interactions — each record containing six behavioral dimension values computed at inference time and a ground-truth binary label indicating whether the user corrected or re-requested the output. This dataset was not constructed for a benchmark proposal. It emerged from 147 days of continuous production operation and reflects real user behavior on real tasks with no experimental scaffolding.');
  p('No publicly available dataset combines production provenance, behavioral instrumentation at the inference level, and correction-signal ground truth. The closest analogues — TruthfulQA, HELM, WinoBias — use reference-answer evaluation in controlled settings, not user correction signals in live deployment. The dataset is the benchmark\'s primary claim to validity, and it exists before the first AIEC milestone payment is made.');

  sssec('Gap in the Current Benchmarking Landscape');
  p('No standardized benchmark currently measures pre-output inference waste — the compute spent generating completions that are subsequently rejected, corrected, or re-requested downstream. Existing AI efficiency benchmarks measure throughput (tokens per second), cost per token, time-to-first-token, and memory utilization. These metrics capture how efficiently a system generates outputs, not whether the outputs generated were worth generating in the first place.');
  p('This is a structural gap. Published estimates put consequential output errors at 15–25% in high-stakes production environments. In a system processing 1 million inferences per day at $0.002 per inference, that represents $3,000–$5,000 in daily wasted compute before accounting for downstream correction labor. No existing benchmark captures this dimension, and operators have no standardized way to measure, compare, or improve it.');

  sssec('Benchmark Design: The Inference Coherence Efficiency Benchmark (ICEB)');
  p('The Inference Coherence Efficiency Benchmark (ICEB) is a standardized evaluation suite measuring the rate at which a deployed LLM system generates completions that are rejected, corrected, or re-requested — and the system\'s ability to detect these trajectories before completion. ICEB comprises four components:');

  sssec('Component 1: Waste Rate Measurement Protocol.');
  p('A standardized instrumentation methodology for measuring inference waste in production deployments using only observable API-level signals. The protocol defines: (a) the six behavioral dimensions to measure; (b) the observation window and sampling frequency; (c) the ground-truth labeling methodology using downstream correction signals; and (d) the statistical aggregation method for computing a deployment-level Waste Rate score. The protocol is model-agnostic, API-based, and requires no access to model weights or internals.');
  p('The six dimensions were selected from the predictive uncertainty and LLM calibration literature as the highest-signal, API-observable proxies for output quality degradation:');
  bullet('Output token entropy. High Shannon entropy in the output distribution is an established proxy for model uncertainty (Malinin & Gales, 2021; Kuhn et al., 2023 "Semantic Uncertainty in NLG"). Entropy is computable from logprobs available in standard API responses.');
  bullet('Response latency variance. Elevated latency variance relative to prompt complexity class signals computational difficulty inconsistent with query scope — a behavioral pattern associated with degraded coherence in autoregressive generation.');
  bullet('Self-consistency across probe completions. Wang et al. (2023) demonstrated that consistency across multiple samples of the same prompt strongly predicts answer correctness. ICEB applies a two-probe consistency check as a lightweight production-feasible approximation.');
  bullet('Length calibration. Verbosity relative to query scope is a documented quality signal: Slobodkin et al. (2023) and Guerreiro et al. (2023) show that output length miscalibration correlates with hallucination and factual error rates.');
  bullet('Semantic drift from recent context. Cosine similarity decay between the output embedding and the recent prompt context measures topic coherence degradation — a signal used in dialogue coherence evaluation (Li et al., 2016; Pang et al., 2020).');
  bullet('Output structure compliance. Structural non-compliance (malformed JSON, broken markdown, incomplete lists when structure was requested) is a direct, zero-ambiguity quality failure measurable without reference answers.');

  sssec('Component 2: Reference Dataset.');
  p('A curated, labeled dataset of 6,742 real production interactions with ground-truth correction labels derived from observed user behavior. Each interaction includes the six behavioral dimension values, the correction/no-correction label, and the task domain category. This dataset serves as the primary validation corpus for the benchmark and will be released publicly under a research license. It is the first production-validated dataset of its kind with this labeling schema.');

  sssec('Component 3: ICEB Score.');
  p('A composite efficiency score combining Waste Rate (proportion of completions followed by correction), Coherence Precision (proportion of flagged inferences that were genuinely low-quality), and Coherence Recall (proportion of low-quality inferences that were flagged). The ICEB Score enables direct comparison across models, deployment configurations, and monitoring approaches. Scoring methodology and reference implementation will be open-sourced.');

  sssec('Component 4: Evaluation Toolkit.');
  p('An open-source Python library implementing the Waste Rate Measurement Protocol, ICEB Score computation, and dataset loading utilities. The toolkit is designed for integration into existing MLOps pipelines with under one hour of setup time. It wraps standard inference API endpoints and requires no model-side changes.');

  sssec('Validation Methodology');
  p('ICEB validation will proceed in three phases corresponding to the three challenge stages:');

  bullet('Stage 1 — Internal validation. Apply ICEB instrumentation to two additional production workloads (beyond the existing PSISHIFT-Eva deployment) and verify that the Waste Rate measurement protocol produces stable, reproducible scores across deployment contexts. Validate that the ICEB Score correlates with operator-reported quality outcomes. Publish preliminary validation report.');
  bullet('Stage 2 — External validation. Partner with three volunteer evaluation sites (research labs or internal tool teams willing to run the toolkit on their inference logs) to validate cross-environment reproducibility. Conduct inter-rater reliability analysis on the ground-truth labeling methodology. Publish full validation dataset and scoring methodology under open license.');
  bullet('Stage 3 — Field adoption. Submit ICEB as a proposed standard to MLCommons and the LLM evaluation working groups active in the AIEC timeframe. Release v1.0 of the evaluation toolkit with documentation, tutorials, and integration guides for vLLM, TGI, and LiteLLM.');

  sssec('Expected Impact of the Benchmark');
  p('A standardized waste measurement benchmark enables three things that are not currently possible: (1) operators can quantify and track their inference waste over time using a shared metric; (2) vendors of efficiency solutions can make independently verifiable waste-reduction claims using a common evaluation surface; (3) researchers can develop and compare coherence-based efficiency methods against a shared baseline.');
  p('Conservative adoption estimate: if ICEB is adopted by 0.5% of U.S. organizations currently operating LLM inference at meaningful scale — approximately 50 organizations — and each achieves a 6% waste reduction as a result of measurement-driven optimization, the aggregate compute saving exceeds $50M annually at current inference pricing. Measurement is the precondition for optimization; the benchmark creates that precondition across the field.');

  sssec('Differentiation from Existing Benchmarks');
  p('HELM, BIG-Bench, MMLU, and related suites evaluate output quality in controlled settings using reference answers. They do not measure production waste — the gap between what a system generates and what users actually needed. HellaSwag, TruthfulQA, and calibration benchmarks measure specific failure modes but do not produce a deployable waste-rate metric for production operators. ICEB fills a structurally different role: it is a production measurement standard, not an academic capability evaluation.');

  // ── Section 5 ─────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();

  sec('SECTION 5: BENCHMARK ADOPTION AND STANDARDIZATION');
  note('(max. 750 words)');

  ssec('5B.  Benchmarking Team — Adoption and Standardization Path');

  sssec('Adoption Opportunity');
  p('The primary adoption path for ICEB is the MLOps toolchain. The evaluation toolkit is designed to integrate with the three most widely deployed open-source inference serving frameworks — vLLM, TGI (Text Generation Inference), and LiteLLM — covering the majority of U.S. enterprise and research LLM deployments. Integration requires adding a single middleware wrapper; no model changes or retraining.');
  p('Secondary adoption paths include: (a) AI observability platforms (Arize, Weights & Biases, LangSmith) that already instrument inference pipelines and can surface ICEB scores natively; (b) cloud inference APIs that can expose ICEB-compatible telemetry as a first-class metric; and (c) AI procurement evaluators who need a standardized efficiency metric for vendor comparison.');

  sssec('Why Now');
  p('Inference cost has become the dominant operational concern for AI-intensive organizations in 2025–2026. The field is actively looking for efficiency metrics beyond tokens-per-second. ICEB arrives at the moment when operators have the strongest motivation to adopt a waste measurement standard — and when the inference toolchain ecosystem (vLLM, TGI, LiteLLM) has stabilized enough to support a middleware integration without ecosystem disruption.');
  p('The reference dataset — 6,742 production interactions with ground-truth correction labels — is a concrete, differentiating asset. No existing benchmarking initiative has a production-validated dataset with this labeling schema. Publishing it openly creates an immediate reason for the research community to engage with ICEB.');

  sssec('Remaining Challenges and Mitigations');
  bullet('Ground-truth label portability. The correction-signal labeling methodology was developed on the PSISHIFT-Eva deployment, which has a specific user interaction pattern. Validation at two additional deployment contexts in Stage 1 will test whether the labeling protocol generalizes. If systematic differences are found, the protocol will be updated before public release.');
  bullet('Benchmark gaming. Any published benchmark risks becoming a target for optimization that improves the score without improving the underlying quality. ICEB mitigates this by grounding the Waste Rate in downstream user correction signals, which are much harder to game than static reference outputs, and by releasing the labeling methodology alongside the score so that gaming attempts are transparent.');
  bullet('Adoption velocity. Benchmark adoption in ML is slow without institutional backing. Stage 3 includes a formal submission to MLCommons and active outreach to the three AI observability platforms most likely to surface ICEB natively, which would expose the metric to their combined user base without requiring individual operator integrations.');

  // ── Section 6 ─────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();

  sec('SECTION 6: WORK PLAN, MILESTONES & BUDGET');
  note('(max. 1,000 words; budget table is in addition to the word limit)');

  ssec('6.  Work Plan');

  sssec('Stage 1 — Benchmark Design and Internal Validation (1 month, Fast Track)');
  p('Finalize ICEB specification: Waste Rate Measurement Protocol, ICEB Score formula, and ground-truth labeling methodology. Apply instrumentation to two additional production workloads for cross-environment reproducibility testing. Clean, label, and package the 6,742-interaction reference dataset for public release. Build evaluation toolkit v0.1 with vLLM and LiteLLM integrations. Publish Stage 1 validation report.');
  p('Deliverable: ICEB specification v1, reference dataset v1, evaluation toolkit v0.1, Stage 1 validation report.');

  sssec('Stage 2 — External Validation and Open Release (5 months, Fast Track)');
  p('Months 1–2: Recruit three external validation sites from distinct deployment contexts: (1) a customer-facing enterprise LLM application such as a support automation or document processing deployment; (2) a developer tools or code-generation workload with high-volume structured-output requirements; (3) a research-adjacent organization or smaller AI-native company within the PI\'s professional network, ensuring at least one site where informal access is already established. Sector diversity is deliberate: the labeling methodology must generalize across task types and output formats to be valid as a general benchmark. Deploy evaluation toolkit at each site. Collect cross-environment reproducibility data. Conduct inter-rater reliability analysis on labeling methodology.');
  p('Months 3–4: Incorporate validation feedback into ICEB specification v1.1. Build TGI integration and complete toolkit documentation. Release reference dataset and scoring methodology under open research license. Publish full validation study.');
  p('Month 5: Release evaluation toolkit v1.0. Begin outreach to AI observability platforms (Arize, W&B, LangSmith) for native ICEB integration. Prepare MLCommons submission package.');
  p('Deliverable: ICEB v1.1, evaluation toolkit v1.0, open reference dataset, published validation study, MLCommons submission draft.');

  sssec('Stage 3 — Standardization and Field Adoption (6 months, Fast Track)');
  p('Submit ICEB to MLCommons LLM efficiency working group. Present at two ML infrastructure conferences. Publish field adoption report covering real-world waste rate measurements across validation sites. Release ICEB v2.0 incorporating community feedback. The ML engineer (retained from Stage 2) maintains the evaluation toolkit, develops integrations for three additional inference frameworks identified through Stage 2 adoption data, and provides deployment support for post-release adopters. The technical writer produces integration guides, API documentation, and community-facing materials supporting ICEB adoption.');
  p('Deliverable: MLCommons submission, ICEB v2.0, field adoption report, public conference presentations.');

  sssec('Principal Investigator');
  p('Megan Middleton is an independent researcher and systems engineer who designed, built, and has operated PSISHIFT-Eva in continuous production since January 2026. Relevant qualifications for this project:');
  p('Production AI system design and operation. PSISHIFT-Eva has run for 147 days without planned downtime, accumulating 6,742 logged interactions from 168 unique accounts. The PI built and maintains the full stack: LLM orchestration, behavioral instrumentation, and the correction-signal labeling pipeline that underlies the ICEB reference dataset.');
  p('Measurement methodology development. The Waste Rate estimation protocol and six-dimensional coherence measurement pipeline were designed, implemented, and validated against production data by the PI. The statistical structure of the validation study in Section 4.1 reflects independent research methodology, not vendor tooling.');
  p('Technical writing and publication. The PI has authored two technical papers from this work: the PSISHIFT Framework Paper (coherence measurement model, dimensional scoring methodology, and system architecture) and the PSISHIFT Signaling Paper (behavioral signal extraction, correction-event labeling protocol, and statistical validation). Both are grounded in the production dataset and are available to reviewers upon request; full citations are listed in Appendix A.');
  p('Self-directed research under resource constraints. The platform was built and operated without institutional funding or computing grants, which is directly relevant to the benchmark\'s focus on measurement under real deployment conditions rather than controlled lab settings.');
  p('PI compensation totals $620,000 across all three stages ($51,700/month equivalent). This is calibrated against senior ML research scientist base salaries at U.S. technology and research organizations: principal-level ML researchers at large technology companies earn $280,000-$450,000 in base salary before equity. STRIDE Ventures is a private challenge not subject to NIH\'s Executive Level II salary cap ($221,900); the figure reflects full-time engagement at a rate consistent with what a researcher at this specialization would cost at a well-resourced organization, adjusted for independent operation without employer-provided benefits, equipment, or institutional infrastructure. Stage 2 ($270,000 over 5 months, $54,000/month) carries the highest per-month rate because it covers the most technically intensive work: external validation coordination, inter-rater reliability analysis, and public toolkit release. Stage 3 ($300,000 over 6 months, $50,000/month) is a longer stage at a slightly lower monthly rate, reflecting the shift toward standardization and outreach responsibilities.');

  sssec('Team Structure and Solo-Founder Risk');
  p('PSISHIFT-Eva is currently a solo initiative, and the application addresses this directly. The milestone structure of the Fast Track is specifically well-matched to the solo stage: Stage 1 is entirely internal validation work — applying existing instrumentation to two additional workloads, packaging the reference dataset, and publishing a validation report. This is work one person with a running production system can legitimately complete in one month. No external partners, coordinated teams, or institutional collaborators are required until Stage 2.');
  p('Stage 2 introduces external validation sites and the first hire: a contract ML engineer engaged for the Stage 2 period. The contract structure — defined scope, fixed term, milestone-backed payment — substantially reduces the institutional credibility requirement compared to a permanent hire. Recruiting begins at the close of Stage 1, by which point the ICEB specification, reference dataset, and evaluation toolkit v0.1 are publicly released under open licenses, providing independently reviewable evidence of project quality. Stage 1 milestone payment having cleared by that point also confirms the project has passed external review by the challenge administrators. A funded open-source benchmark with a published production dataset is a substantive and portfolio-relevant engagement for mid-career ML practitioners; this type of contract role is common in the ML infrastructure community and does not require prior institutional affiliation to attract qualified candidates. AIEC milestone payments are gated to deliverables, so the funder carries no exposure on solo execution past Stage 1 without seeing a validated output first.');
  p('Stage 3 retains the ML engineer from Stage 2 (toolkit maintenance and framework integrations) and adds one technical writer for documentation and community outreach. No federal computing resources are anticipated; all measurement workloads run on standard cloud infrastructure budgeted in Other Direct Costs.');

  sssec('Risk Management');
  p('Primary technical risk: the labeling methodology may not generalize cleanly to validation sites with different user interaction patterns. Mitigation: Stage 1 includes two cross-environment validation runs before any public release, with a defined threshold for label consistency (target: >85% agreement with site-reported correction rates).');
  p('Primary adoption risk: ML benchmarks are slow to gain traction without institutional backing. Mitigation: the open reference dataset — which has independent research value regardless of ICEB adoption — creates a reason for the research community to engage before the benchmark achieves institutional status.');

  // Budget table
  ck(90);
  ssec('6.1  Budget Summary');
  note('All figures in U.S. dollars. Stage amounts represent the milestone payment for each stage.');

  y += 2;
  const bRows = [
    ['Cost Element', 'Stage 1 — Milestone $', 'Stage 2 — Milestone $', 'Stage 3 — Milestone $', 'Total Proposed'],
    ['DIRECT LABOR', '', '', '', ''],
    ['Founder / Principal Investigator', '$50,000', '$270,000', '$300,000', '$620,000'],
    ['ML Engineer (Stage 2+)', '$0', '$180,000', '$180,000', '$360,000'],
    ['Technical Writer (Stage 3)', '$0', '$0', '$100,000', '$100,000'],
    ['TOTAL DIRECT LABOR', '$50,000', '$450,000', '$580,000', '$1,080,000'],
    ['OTHER DIRECT COSTS', '', '', '', ''],
    ['Compute / cloud services', '$20,000', '$80,000', '$100,000', '$200,000'],
    ['Equipment & materials', '$15,000', '$15,000', '$10,000', '$40,000'],
    ['Travel & conferences', '$0', '$20,000', '$40,000', '$60,000'],
    ['Statistical consulting (validation study design)', '$20,000', '$50,000', '$30,000', '$100,000'],
    ['Legal / open-source licensing counsel', '$15,000', '$20,000', '$15,000', '$50,000'],
    ['External validation site coordination', '$0', '$80,000', '$60,000', '$140,000'],
    ['Security & code audit (toolkit release)', '$0', '$35,000', '$0', '$35,000'],
    ['MLCommons submission & standards outreach', '$0', '$0', '$45,000', '$45,000'],
    ['TOTAL OTHER DIRECT COSTS', '$70,000', '$300,000', '$300,000', '$670,000'],
    ['TOTAL PRICE', '$120,000', '$750,000', '$880,000', '$1,750,000'],
  ];

  const bColW = [mw * 0.32, mw * 0.17, mw * 0.17, mw * 0.17, mw * 0.17];
  const bRowH = 7.5;
  doc.setFontSize(8.5);
  const boldRows = new Set([0, 1, 5, 6, 15, 16]);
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

  ssec('6.2  Budget Notes');
  p('External validation site coordination ($140,000 total: $80,000 in Stage 2, $60,000 in Stage 3) covers legal and data handling agreements with each site, standardized onboarding support to ensure consistent toolkit deployment, site-specific configuration for proprietary inference logging formats, and the coordination cost of conducting a structured inter-rater reliability study across three geographically distributed organizations. This is not infrastructure spend; it is the direct research coordination cost of a multi-site reproducibility study where participating organizations contribute operational data and access, not cash. The Stage 3 ML engineer ($180,000 over 6 months) is retained from Stage 2 and transitions into toolkit maintenance, development of integrations for additional inference frameworks identified during Stage 2, and deployment support for post-release adopters. This scope is distinct from the technical writer, who covers documentation, API guides, and community-facing outreach.');
  y += 4;

  ssec('6.3  In-Kind Contributions');
  note('(max. 200 words)');
  p('PSISHIFT-Eva does not have confirmed in-kind commitments from external partners at this stage. The primary in-kind contribution is the founder\'s pre-grant labor and the existing production platform, reference dataset, and measurement methodology — representing an estimated 1,500–2,000 hours of engineering and research work contributed as background IP, covering system design, instrumentation build-out, data collection infrastructure, and the labeling methodology development that underlies the ICEB reference dataset.');
  p('The 6,742-interaction reference dataset with ground-truth correction labels is contributed as in-kind. Its collection and labeling required continuous production operation over 147 days and represents a direct cost that has already been absorbed by the founder. This dataset is the core validation asset for the benchmark and would cost an estimated $80,000–$120,000 to collect from scratch through a paid data collection program.');

  // ── Section 7 ─────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();

  sec('SECTION 7: VISION & REAL-WORLD COMMERCIAL IMPACT');

  ssec('7.1  Vision & Real-World Commercial Impact');
  note('(max. 250 words)');

  p('The long-term vision is a standard efficiency metric for production LLM inference — one that operators can track, vendors can cite, and procurement teams can use for comparison, the same way latency and throughput are cited today. The Inference Coherence Efficiency Benchmark fills the specific gap that all current inference metrics leave open: how much of the compute spent actually produced output the user needed.');
  p('The real-world commercial impact operates at two levels. The first is direct. NVIDIA data center revenue reached $115B in FY2025; with U.S. AI deployments representing approximately 40% of global compute and inference comprising an estimated 40-60% of operational workloads by utilization (SemiAnalysis, 2024), U.S. enterprise inference spend is estimated at $18-28B annually. Of that, inferences generating downstream corrections — the waste ICEB measures — occur at rates of 15-25% in production based on published analyses cited in Section 4.2(B). Assuming a conservative 15% waste rate against $20B in U.S. inference spend, annual waste totals approximately $3B. Benchmark-driven optimization reducing that by 6% — the low end of the Section 5B estimate, consistent with modest measurement-directed process improvement — yields roughly $180M in recoverable compute annually at full industry penetration. At 30% adoption within three years of release, the recoverable waste attributable to ICEB-adopting deployments is approximately $54M annually. The $54M figure is the near-term addressable target; $180M is the ceiling if ICEB becomes the standard measurement methodology across U.S. enterprise inference. The second level is structural: a shared measurement standard makes the entire efficiency solutions market more competitive and more accountable, benefiting operators who buy solutions and raising the bar for vendors who sell them.');
  p('U.S. competitiveness is directly served. A measurement standard developed, validated, and released by a U.S.-based initiative — and submitted to MLCommons, which sets international ML benchmarking norms — positions U.S. methodology at the center of how AI efficiency is evaluated globally. Measurement standards have outsized influence: the organization that defines how efficiency is measured shapes how efficiency is pursued.');

  // ── Appendix A ────────────────────────────────────────────────────────────
  doc.addPage(); y = m; header();
  sec('APPENDIX A: Referenced Publications');
  p('The following manuscripts are referenced in Section 5 (Team Qualifications). Both are grounded in the PSISHIFT-Eva production dataset and are available to reviewers upon request. If the STRIDE portal supports supplementary attachments, both manuscripts will be included with the submission; otherwise they are available upon direct reviewer inquiry through the challenge administrators.');
  p('1. Middleton, M. (2026). "The PSISHIFT Framework: Measuring Inference Coherence in Production AI Systems." Covers the coherence measurement model, the six-dimensional scoring methodology, and the PSISHIFT-Eva system architecture. Manuscript available upon reviewer request.');
  p('2. Middleton, M. (2026). "PSISHIFT Behavioral Signaling: Extracting Correction Signals from Production LLM Interactions." Covers behavioral signal extraction from interaction logs, the correction-event labeling protocol, and statistical validation against the 6,742-interaction production dataset. Manuscript available upon reviewer request.');

  // ── Footers ────────────────────────────────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(150, 150, 150);
    doc.text(`Page ${i} of ${totalPages}`, pw / 2, ph - 10, { align: 'center' });
    doc.text('PSISHIFT-Eva — STRIDE Ventures AI Efficiency Challenge — Confidential', m, ph - 10);
  }

  doc.save('PSISHIFT-Eva-STRIDE-Benchmarking-Concept-Paper.pdf');
}
