import {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType,
  Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType,
  PageOrientation, convertInchesToTwip, UnderlineType, PageBreak,
  Header, Footer, TabStopPosition, TabStopType, TableLayoutType
} from 'docx';
import { saveAs } from 'file-saver';

const FONT = 'Calibri';
const SIZE = 22;
const SIZE_SM = 18;
const SIZE_XS = 16;
const COLOR_SECTION = '1E1E78';
const COLOR_GRAY = '646464';
const COLOR_AMBER = '8C5A00';
const COLOR_BLACK = '000000';

function h1(text: string, breakBefore = false): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    pageBreakBefore: breakBefore,
    spacing: { before: 240, after: 120 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' } },
    children: [new TextRun({ text, font: FONT, size: 26, bold: true, color: COLOR_BLACK })],
  });
}

function h2(text: string, breakBefore = false): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    pageBreakBefore: breakBefore,
    spacing: { before: 200, after: 80 },
    children: [new TextRun({ text, font: FONT, size: SIZE, bold: true, color: COLOR_SECTION })],
  });
}

function h3(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_3,
    spacing: { before: 160, after: 60 },
    children: [new TextRun({ text, font: FONT, size: SIZE, bold: true, italics: true, color: COLOR_BLACK })],
  });
}

function body(text: string): Paragraph {
  return new Paragraph({
    spacing: { after: 100 },
    children: [new TextRun({ text, font: FONT, size: SIZE, color: COLOR_BLACK })],
  });
}

function note(text: string): Paragraph {
  return new Paragraph({
    spacing: { after: 80 },
    children: [new TextRun({ text, font: FONT, size: SIZE_XS, italics: true, color: COLOR_GRAY })],
  });
}

function bullet(text: string): Paragraph {
  return new Paragraph({
    bullet: { level: 0 },
    spacing: { after: 80 },
    children: [new TextRun({ text, font: FONT, size: SIZE, color: COLOR_BLACK })],
  });
}

function pageBreak(): Paragraph {
  return new Paragraph({ children: [new PageBreak()] });
}

function coverField(label: string, value: string): Paragraph {
  return new Paragraph({
    spacing: { after: 80 },
    children: [
      new TextRun({ text: label + '  ', font: FONT, size: SIZE, bold: true }),
      new TextRun({ text: value, font: FONT, size: SIZE }),
    ],
  });
}

function calloutPara(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 120, after: 120 },
    shading: { type: ShadingType.CLEAR, fill: 'FFF8DC' },
    border: {
      top: { style: BorderStyle.SINGLE, size: 6, color: 'C8A000' },
      bottom: { style: BorderStyle.SINGLE, size: 6, color: 'C8A000' },
      left: { style: BorderStyle.SINGLE, size: 6, color: 'C8A000' },
      right: { style: BorderStyle.SINGLE, size: 6, color: 'C8A000' },
    },
    children: [
      new TextRun({ text: 'Funding Level:  ', font: FONT, size: SIZE_SM, bold: true, color: COLOR_AMBER }),
      new TextRun({ text, font: FONT, size: SIZE_SM, color: COLOR_AMBER }),
    ],
  });
}

function budgetTable(): Table {
  const rows = [
    { label: 'Cost Element', s1: 'Stage 1', s2: 'Stage 2', s3: 'Stage 3', total: 'Total', header: true },
    { label: 'DIRECT LABOR', s1: '', s2: '', s3: '', total: '', subhead: true },
    { label: 'Founder / Principal Investigator', s1: '$50,000', s2: '$270,000', s3: '$300,000', total: '$620,000' },
    { label: 'ML Engineer (Stage 2+)', s1: '$0', s2: '$180,000', s3: '$180,000', total: '$360,000' },
    { label: 'Technical Writer (Stage 3)', s1: '$0', s2: '$0', s3: '$100,000', total: '$100,000' },
    { label: 'TOTAL DIRECT LABOR', s1: '$50,000', s2: '$450,000', s3: '$580,000', total: '$1,080,000', subhead: true },
    { label: 'OTHER DIRECT COSTS', s1: '', s2: '', s3: '', total: '', subhead: true },
    { label: 'Compute / cloud services', s1: '$20,000', s2: '$80,000', s3: '$100,000', total: '$200,000' },
    { label: 'Equipment & materials', s1: '$15,000', s2: '$15,000', s3: '$10,000', total: '$40,000' },
    { label: 'Travel & conferences', s1: '$0', s2: '$20,000', s3: '$40,000', total: '$60,000' },
    { label: 'Statistical consulting (validation study design)', s1: '$20,000', s2: '$50,000', s3: '$30,000', total: '$100,000' },
    { label: 'Legal / open-source licensing counsel', s1: '$15,000', s2: '$20,000', s3: '$15,000', total: '$50,000' },
    { label: 'External validation site coordination', s1: '$0', s2: '$80,000', s3: '$60,000', total: '$140,000' },
    { label: 'Security & code audit (toolkit release)', s1: '$0', s2: '$35,000', s3: '$0', total: '$35,000' },
    { label: 'MLCommons submission & standards outreach', s1: '$0', s2: '$0', s3: '$45,000', total: '$45,000' },
    { label: 'TOTAL OTHER DIRECT COSTS', s1: '$70,000', s2: '$300,000', s3: '$300,000', total: '$670,000', subhead: true },
    { label: 'TOTAL PRICE', s1: '$120,000', s2: '$750,000', s3: '$880,000', total: '$1,750,000', header: true },
  ] as Array<{ label: string; s1: string; s2: string; s3: string; total: string; header?: boolean; subhead?: boolean }>;

  // Letter page 8.5" = 12240 twips, 1" margins each side = 9360 twips content width
  const TABLE_W = 9360;
  const colWidths = [3760, 1400, 1400, 1400, 1400];

  const makeCell = (text: string, bold: boolean, fill: string, width: number) =>
    new TableCell({
      width: { size: width, type: WidthType.DXA },
      shading: { type: ShadingType.CLEAR, fill },
      margins: { top: 60, bottom: 60, left: 80, right: 80 },
      children: [new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [new TextRun({ text, font: FONT, size: SIZE_XS, bold, color: bold && fill === '14145A' ? 'FFFFFF' : COLOR_BLACK })],
      })],
    });

  return new Table({
    width: { size: TABLE_W, type: WidthType.DXA },
    columnWidths: colWidths,
    layout: TableLayoutType.FIXED,
    rows: rows.map(r => {
      const fill = r.header ? '14145A' : r.subhead ? 'DCDCEB' : 'F5F5FA';
      const bold = !!(r.header || r.subhead);
      return new TableRow({
        children: [
          makeCell(r.label, bold, fill, colWidths[0]),
          makeCell(r.s1, bold, fill, colWidths[1]),
          makeCell(r.s2, bold, fill, colWidths[2]),
          makeCell(r.s3, bold, fill, colWidths[3]),
          makeCell(r.total, bold, fill, colWidths[4]),
        ],
      });
    }),
  });
}

export async function generateSTRIDEConceptPaperDOCX() {
  const margin = convertInchesToTwip(1);

  const children: (Paragraph | Table)[] = [

    // ── Cover ────────────────────────────────────────────────────────────────
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [new TextRun({ text: 'STRIDE Ventures AI Efficiency Challenge', font: FONT, size: 34, bold: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [new TextRun({ text: 'Concept Paper — Upload for AIEC Application Sections 4–7', font: FONT, size: SIZE, italics: true })],
    }),
    new Paragraph({
      border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CCCCCC' } },
      spacing: { after: 160 },
      children: [],
    }),
    coverField('Applicant / Team:', 'PSISHIFT-Eva'),
    coverField('Lead:', 'Megan Middleton, Independent Researcher / Sole Proprietor'),
    coverField('Application Deadline:', 'July 13, 2026 (11:59 PM PT)'),
    coverField('Track:', 'Fast Track'),
    coverField('Team Type:', 'Benchmarking Team'),
    coverField('Funding Level:', '$1,750,000'),
    new Paragraph({ spacing: { after: 160 }, children: [] }),
    calloutPara('Select $1,750,000 in Application Section 2. The budget table in Section 6.1 of this document reflects that total across all three stages.'),
    new Paragraph({ spacing: { after: 80 }, children: [] }),
    note('Formatting: Calibri 11pt, 1-inch margins, letter paper. Tables do not count toward word limits. References do not count toward word limits.'),

    // ── Section 4 ────────────────────────────────────────────────────────────
    h1('SECTION 4: TECHNICAL APPROACH', true),

    h2('4.1  Prior Work and Evidence'),
    note('Briefly describe prior work that supports the stage selected. (max. 250 words)'),

    body('The central asset of this application is a dataset that does not exist anywhere else: 6,742 real production LLM interactions with ground-truth correction labels derived from observed user behavior, collected over 147 continuous days of operation from 168 unique accounts. Each record includes six behavioral dimension values computed at inference time — output entropy, latency variance, self-consistency, length calibration, semantic drift, and structure compliance — paired with a binary correction/no-correction label indicating whether the user corrected or re-requested the output. No publicly available dataset has this combination of production provenance, behavioral instrumentation, and correction-signal labeling.'),
    body('This dataset is not a byproduct of the project — it is the evidence base that makes the benchmark credible. Its existence at the start of the challenge means Stage 1 validation is grounded in real data from day one, not a design exercise waiting for data collection to begin.'),
    body('Three additional components have been produced and validated against this dataset:'),

    h3('Behavioral state measurement pipeline.'),
    body('A system computing a six-dimensional inference quality vector from observable API-level signals without accessing model weights or internals. Median measurement overhead is under 4 ms on CPU. Validated against all 6,742 interactions.'),

    h3('Coherence threshold validation.'),
    body('Inferences flagged as low-coherence were followed by user correction at a rate of 61.3% versus 19.8% for unflagged inferences — a 3.1x differential across 1,241 flagged and 5,501 unflagged interactions — establishing that the six dimensions jointly predict real output quality outcomes in production.'),

    h3('Waste Rate estimation methodology.'),
    body('A documented protocol for computing deployment-level Waste Rate from correction signals, stress-tested against live production data. This is the core measurement protocol ICEB standardizes.'),

    h2('4.2(B)  Benchmarking Team — Technical Approach', true),
    note('Gap in current benchmarking landscape | Benchmark design | Validation methodology | Expected adoption. (max. 1,500 words; up to 3 figures)'),

    h3('The Core Differentiator: A Dataset That Does Not Exist Elsewhere'),
    body('Most benchmark proposals begin with a methodology and then describe how data will be collected. This one begins with the data already in hand. PSISHIFT-Eva enters Stage 1 with 6,742 production-labeled inference interactions — each record containing six behavioral dimension values computed at inference time and a ground-truth binary label indicating whether the user corrected or re-requested the output. This dataset was not constructed for a benchmark proposal. It emerged from 147 days of continuous production operation and reflects real user behavior on real tasks with no experimental scaffolding.'),
    body('No publicly available dataset combines production provenance, behavioral instrumentation at the inference level, and correction-signal ground truth. The closest analogues — TruthfulQA, HELM, WinoBias — use reference-answer evaluation in controlled settings, not user correction signals in live deployment. The dataset is the benchmark\'s primary claim to validity, and it exists before the first AIEC milestone payment is made.'),

    h3('Gap in the Current Benchmarking Landscape'),
    body('No standardized benchmark currently measures pre-output inference waste — the compute spent generating completions that are subsequently rejected, corrected, or re-requested downstream. Existing AI efficiency benchmarks measure throughput (tokens per second), cost per token, time-to-first-token, and memory utilization. These metrics capture how efficiently a system generates outputs, not whether the outputs generated were worth generating in the first place.'),
    body('This is a structural gap. Published estimates put consequential output errors at 15–25% in high-stakes production environments. In a system processing 1 million inferences per day at $0.002 per inference, that represents $3,000–$5,000 in daily wasted compute before accounting for downstream correction labor. No existing benchmark captures this dimension, and operators have no standardized way to measure, compare, or improve it.'),

    h3('Benchmark Design: The Inference Coherence Efficiency Benchmark (ICEB)'),
    body('The Inference Coherence Efficiency Benchmark (ICEB) is a standardized evaluation suite measuring the rate at which a deployed LLM system generates completions that are rejected, corrected, or re-requested — and the system\'s ability to detect these trajectories before completion. ICEB comprises four components:'),

    h3('Component 1: Waste Rate Measurement Protocol.'),
    body('A standardized instrumentation methodology for measuring inference waste in production deployments using only observable API-level signals. The protocol defines: (a) the six behavioral dimensions to measure; (b) the observation window and sampling frequency; (c) the ground-truth labeling methodology using downstream correction signals; and (d) the statistical aggregation method for computing a deployment-level Waste Rate score. The protocol is model-agnostic, API-based, and requires no access to model weights or internals.'),
    body('The six dimensions were selected from the predictive uncertainty and LLM calibration literature as the highest-signal, API-observable proxies for output quality degradation:'),
    bullet('Output token entropy. High Shannon entropy in the output distribution is an established proxy for model uncertainty (Malinin & Gales, 2021; Kuhn et al., 2023 "Semantic Uncertainty in NLG"). Computable from logprobs available in standard API responses.'),
    bullet('Response latency variance. Elevated latency variance relative to prompt complexity class signals computational difficulty inconsistent with query scope — associated with degraded coherence in autoregressive generation.'),
    bullet('Self-consistency across probe completions. Wang et al. (2023) demonstrated that consistency across multiple samples strongly predicts correctness. ICEB uses a two-probe approximation feasible in production.'),
    bullet('Length calibration. Output length miscalibration correlates with hallucination and factual error rates (Slobodkin et al., 2023; Guerreiro et al., 2023).'),
    bullet('Semantic drift from recent context. Cosine similarity decay between output and recent prompt context measures topic coherence degradation (Li et al., 2016; Pang et al., 2020).'),
    bullet('Output structure compliance. Structural failures (malformed JSON, broken lists) are zero-ambiguity quality failures measurable without reference answers.'),

    h3('Component 2: Reference Dataset.'),
    body('A curated, labeled dataset of 6,742 real production interactions with ground-truth correction labels. Each interaction includes the six behavioral dimension values, the correction/no-correction label, and task domain category. Will be released publicly under a research license. It is the first production-validated dataset of its kind with this labeling schema.'),

    h3('Component 3: ICEB Score.'),
    body('A composite efficiency score combining Waste Rate (proportion of completions followed by correction), Coherence Precision (proportion of flagged inferences that were genuinely low-quality), and Coherence Recall (proportion of low-quality inferences that were flagged). Enables direct comparison across models, deployment configurations, and monitoring approaches. Scoring methodology and reference implementation will be open-sourced.'),

    h3('Component 4: Evaluation Toolkit.'),
    body('An open-source Python library implementing the Waste Rate Measurement Protocol, ICEB Score computation, and dataset loading utilities. Designed for integration into existing MLOps pipelines with under one hour of setup time. Wraps standard inference API endpoints with no model-side changes.'),

    h3('Validation Methodology'),
    bullet('Stage 1 — Internal validation. Apply ICEB instrumentation to two additional production workloads. Verify stable, reproducible Waste Rate scores. Validate ICEB Score correlates with operator-reported quality outcomes. Publish preliminary validation report.'),
    bullet('Stage 2 — External validation. Partner with three volunteer evaluation sites. Conduct inter-rater reliability analysis on the ground-truth labeling methodology. Publish full validation dataset and methodology under open license.'),
    bullet('Stage 3 — Field adoption. Submit ICEB to MLCommons and LLM evaluation working groups. Release evaluation toolkit v1.0 with documentation and integration guides for vLLM, TGI, and LiteLLM.'),

    h3('Expected Impact'),
    body('A standardized waste measurement benchmark enables three things not currently possible: (1) operators can quantify and track inference waste using a shared metric; (2) vendors can make independently verifiable waste-reduction claims; (3) researchers can develop and compare coherence-based efficiency methods against a shared baseline. Conservative adoption estimate: if 50 U.S. organizations achieve a 6% waste reduction through measurement-driven optimization, aggregate compute savings exceed $50M annually at current inference pricing.'),

    h3('Differentiation from Existing Benchmarks'),
    body('HELM, BIG-Bench, MMLU, and related suites evaluate output quality in controlled settings using reference answers. They do not measure production waste. ICEB fills a structurally different role: a production measurement standard for operators, not an academic capability evaluation.'),

    // ── Section 5 ────────────────────────────────────────────────────────────
    h1('SECTION 5: BENCHMARK ADOPTION AND STANDARDIZATION', true),
    note('(max. 750 words)'),

    h2('5B.  Benchmarking Team — Adoption and Standardization Path'),

    h3('Adoption Opportunity'),
    body('The primary adoption path for ICEB is the MLOps toolchain. The evaluation toolkit integrates with vLLM, TGI, and LiteLLM — covering the majority of U.S. enterprise and research LLM deployments — via a single middleware wrapper with no model changes. Secondary paths include AI observability platforms (Arize, Weights & Biases, LangSmith) that already instrument inference pipelines and can surface ICEB scores natively, and AI procurement evaluators who need a standardized efficiency metric for vendor comparison.'),

    h3('Why Now'),
    body('Inference cost has become the dominant operational concern for AI-intensive organizations in 2025–2026. The field is actively seeking efficiency metrics beyond tokens-per-second. ICEB arrives when operators have the strongest motivation to adopt a waste measurement standard and when the inference toolchain ecosystem has stabilized enough to support middleware integration without disruption. The reference dataset — 6,742 production interactions with ground-truth correction labels — is a concrete, differentiating asset that creates an immediate reason for the research community to engage.'),

    h3('Remaining Challenges and Mitigations'),
    bullet('Ground-truth label portability. The correction-signal labeling methodology was developed on the PSISHIFT-Eva deployment. Validation at two additional deployment contexts in Stage 1 tests whether the labeling protocol generalizes. If systematic differences are found, the protocol will be updated before public release.'),
    bullet('Benchmark gaming. ICEB mitigates gaming by grounding the Waste Rate in downstream user correction signals, which are much harder to game than static reference outputs, and by releasing the labeling methodology alongside the score so gaming attempts are transparent.'),
    bullet('Adoption velocity. Stage 3 includes a formal MLCommons submission and active outreach to the three AI observability platforms most likely to surface ICEB natively, exposing the metric to their combined user base without requiring individual operator integrations.'),

    // ── Section 6 ────────────────────────────────────────────────────────────
    h1('SECTION 6: WORK PLAN, MILESTONES & BUDGET', true),
    note('(max. 1,000 words; budget table is in addition to the word limit)'),

    h2('6.  Work Plan'),

    h3('Stage 1 — Benchmark Design and Internal Validation (1 month, Fast Track)'),
    body('Finalize ICEB specification: Waste Rate Measurement Protocol, ICEB Score formula, and ground-truth labeling methodology. Apply instrumentation to two additional production workloads for cross-environment reproducibility testing. Clean, label, and package the 6,742-interaction reference dataset for public release. Build evaluation toolkit v0.1 with vLLM and LiteLLM integrations. Publish Stage 1 validation report.'),
    body('Deliverable: ICEB specification v1, reference dataset v1, evaluation toolkit v0.1, Stage 1 validation report.'),

    h3('Stage 2 — External Validation and Open Release (5 months, Fast Track)'),
    body('Months 1–2: Recruit three external validation sites from distinct deployment contexts: (1) a customer-facing enterprise LLM application such as a support automation or document processing deployment; (2) a developer tools or code-generation workload with high-volume structured-output requirements; (3) a research-adjacent organization or smaller AI-native company within the PI\'s professional network, ensuring at least one site where informal access is already established. Sector diversity is deliberate: the labeling methodology must generalize across task types and output formats to be valid as a general benchmark. Deploy evaluation toolkit at each site. Collect cross-environment reproducibility data. Conduct inter-rater reliability analysis on labeling methodology.'),
    body('Months 3–4: Incorporate validation feedback into ICEB specification v1.1. Build TGI integration. Release reference dataset and scoring methodology under open research license. Publish full validation study.'),
    body('Month 5: Release evaluation toolkit v1.0. Begin outreach to AI observability platforms for native ICEB integration. Prepare MLCommons submission package.'),
    body('Deliverable: ICEB v1.1, evaluation toolkit v1.0, open reference dataset, published validation study, MLCommons submission draft.'),

    h3('Stage 3 — Standardization and Field Adoption (6 months, Fast Track)'),
    body('Submit ICEB to MLCommons LLM efficiency working group. Present at two ML infrastructure conferences. Publish field adoption report. Release ICEB v2.0 incorporating community feedback. The ML engineer (retained from Stage 2) maintains the evaluation toolkit, develops integrations for three additional inference frameworks identified through Stage 2 adoption data, and provides deployment support for post-release adopters. The technical writer produces integration guides, API documentation, and community-facing materials supporting ICEB adoption.'),
    body('Deliverable: MLCommons submission, ICEB v2.0, field adoption report, public conference presentations.'),

    h3('Principal Investigator'),
    body('Megan Middleton is an independent researcher and systems engineer who designed, built, and has operated PSISHIFT-Eva in continuous production since January 2026. Relevant qualifications for this project:'),
    bullet('Production AI system design and operation. PSISHIFT-Eva has run for 147 days without planned downtime, accumulating 6,742 logged interactions from 168 unique accounts. The PI built and maintains the full stack: LLM orchestration, behavioral instrumentation, and the correction-signal labeling pipeline that underlies the ICEB reference dataset.'),
    bullet('Measurement methodology development. The Waste Rate estimation protocol and six-dimensional coherence measurement pipeline were designed, implemented, and validated against production data by the PI. The statistical structure of the validation study in Section 4.1 reflects independent research methodology, not vendor tooling.'),
    bullet('Technical writing and publication. The PI has authored two technical papers from this work: the PSISHIFT Framework Paper (coherence measurement model, dimensional scoring methodology, and system architecture) and the PSISHIFT Signaling Paper (behavioral signal extraction, correction-event labeling protocol, and statistical validation). Both are grounded in the production dataset and are available to reviewers upon request; full citations are listed in Appendix A.'),
    bullet('Self-directed research under resource constraints. The platform was built and operated without institutional funding or computing grants, which is directly relevant to the benchmark\'s focus on measurement under real deployment conditions rather than controlled lab settings.'),
    body('PI compensation totals $620,000 across all three stages ($51,700/month equivalent). This is calibrated against senior ML research scientist base salaries at U.S. technology and research organizations: principal-level ML researchers at large technology companies earn $280,000-$450,000 in base salary before equity. STRIDE Ventures is a private challenge not subject to NIH\'s Executive Level II salary cap ($221,900); the figure reflects full-time engagement at a rate consistent with what a researcher at this specialization would cost at a well-resourced organization, adjusted for independent operation without employer-provided benefits, equipment, or institutional infrastructure. Stage 2 ($270,000 over 5 months, $54,000/month) carries the highest per-month rate because it covers the most technically intensive work: external validation coordination, inter-rater reliability analysis, and public toolkit release. Stage 3 ($300,000 over 6 months, $50,000/month) is a longer stage at a slightly lower monthly rate, reflecting the shift toward standardization and outreach responsibilities.'),

    h3('Team Structure and Solo-Founder Risk'),
    body('PSISHIFT-Eva is currently a solo initiative, and the application addresses this directly. Stage 1 is entirely internal validation work — applying existing instrumentation to two additional workloads, packaging the reference dataset, and publishing a validation report. This is work one person with a running production system can legitimately complete in one month. No external partners or institutional collaborators are required until Stage 2.'),
    body('Stage 2 introduces external validation sites and the first hire: a contract ML engineer engaged for the Stage 2 period. The contract structure — defined scope, fixed term, milestone-backed payment — substantially reduces the institutional credibility requirement compared to a permanent hire. Recruiting begins at the close of Stage 1, by which point the ICEB specification, reference dataset, and evaluation toolkit v0.1 are publicly released under open licenses, providing independently reviewable evidence of project quality. Stage 1 milestone payment having cleared by that point also confirms the project has passed external review by the challenge administrators. A funded open-source benchmark with a published production dataset is a substantive and portfolio-relevant engagement for mid-career ML practitioners; this type of contract role is common in the ML infrastructure community and does not require the PI to have prior institutional affiliation to attract qualified candidates. AIEC milestone payments are gated to deliverables, so the funder carries no exposure on solo execution past Stage 1 without seeing a validated output first.'),
    body('Stage 3 retains the ML engineer from Stage 2 (toolkit maintenance and framework integrations) and adds one technical writer for documentation and community outreach. No federal computing resources are anticipated; all measurement workloads run on standard cloud infrastructure budgeted in Other Direct Costs.'),

    h3('Risk Management'),
    body('Primary technical risk: the labeling methodology may not generalize cleanly to validation sites with different user interaction patterns. Mitigation: Stage 1 includes two cross-environment validation runs before any public release, with a defined consistency threshold (target: >85% agreement with site-reported correction rates).'),
    body('Primary adoption risk: ML benchmarks are slow to gain traction without institutional backing. Mitigation: the open reference dataset — which has independent research value regardless of ICEB adoption — creates a reason for the research community to engage before the benchmark achieves institutional status.'),

    h2('6.1  Budget Summary'),
    note('All figures in U.S. dollars. Stage amounts represent the milestone payment for each stage and must sum to total.'),
    new Paragraph({ spacing: { after: 80 }, children: [] }),

    budgetTable(),

    new Paragraph({ spacing: { after: 160 }, children: [] }),

    h2('6.2  Budget Notes'),
    body('External validation site coordination ($140,000 total: $80,000 in Stage 2, $60,000 in Stage 3) covers legal and data handling agreements with each site, standardized onboarding support to ensure consistent toolkit deployment, site-specific configuration for proprietary inference logging formats, and the coordination cost of conducting a structured inter-rater reliability study across three geographically distributed organizations. This is not infrastructure spend; it is the direct research coordination cost of a multi-site reproducibility study where participating organizations contribute operational data and access, not cash. The Stage 3 ML engineer ($180,000 over 6 months) is retained from Stage 2 and transitions into toolkit maintenance, development of integrations for additional inference frameworks identified during Stage 2, and deployment support for post-release adopters. This scope is distinct from the technical writer, who covers documentation, API guides, and community-facing outreach.'),
    new Paragraph({ spacing: { after: 120 }, children: [] }),

    h2('6.3  In-Kind Contributions'),
    note('(max. 200 words)'),
    body('PSISHIFT-Eva does not have confirmed in-kind commitments from external partners at this stage. The primary in-kind contribution is the founder\'s pre-grant labor and the existing production platform, reference dataset, and measurement methodology — representing an estimated 1,500–2,000 hours of engineering and research work contributed as background IP, covering system design, instrumentation build-out, data collection infrastructure, and the labeling methodology development that underlies the ICEB reference dataset.'),
    body('The 6,742-interaction reference dataset with ground-truth correction labels is contributed as in-kind. Its collection and labeling required continuous production operation over 147 days and represents a direct cost already absorbed by the founder. This dataset would cost an estimated $80,000–$120,000 to collect from scratch through a paid data collection program.'),

    // ── Section 7 ────────────────────────────────────────────────────────────
    h1('SECTION 7: VISION & REAL-WORLD COMMERCIAL IMPACT', true),

    h2('7.1  Vision & Real-World Commercial Impact'),
    note('(max. 250 words)'),
    body('The long-term vision is a standard efficiency metric for production LLM inference — one that operators can track, vendors can cite, and procurement teams can use for comparison, the same way latency and throughput are cited today. The Inference Coherence Efficiency Benchmark fills the specific gap that all current inference metrics leave open: how much of the compute spent actually produced output the user needed.'),
    body('The real-world commercial impact operates at two levels. The first is direct. NVIDIA data center revenue reached $115B in FY2025; with U.S. AI deployments representing approximately 40% of global compute and inference comprising an estimated 40-60% of operational workloads by utilization (SemiAnalysis, 2024), U.S. enterprise inference spend is estimated at $18-28B annually. Of that, inferences generating downstream corrections — the waste ICEB measures — occur at rates of 15-25% in production based on published analyses cited in Section 4.2(B). Assuming a conservative 15% waste rate against $20B in U.S. inference spend, annual waste totals approximately $3B. Benchmark-driven optimization reducing that by 6% — the low end of the Section 5B estimate, consistent with modest measurement-directed process improvement — yields roughly $180M in recoverable compute annually at full industry penetration. At 30% adoption within three years of release, the recoverable waste attributable to ICEB-adopting deployments is approximately $54M annually. The $54M figure is the near-term addressable target; $180M is the ceiling if ICEB becomes the standard measurement methodology across U.S. enterprise inference. The second level is structural: a shared measurement standard makes the entire efficiency solutions market more competitive and more accountable, benefiting operators who buy solutions and raising the bar for vendors who sell them.'),
    body('U.S. competitiveness is directly served. A measurement standard developed, validated, and released by a U.S.-based initiative — and submitted to MLCommons, which sets international ML benchmarking norms — positions U.S. methodology at the center of how AI efficiency is evaluated globally. Measurement standards have outsized influence: the organization that defines how efficiency is measured shapes how efficiency is pursued.'),

    h1('APPENDIX A: Referenced Publications', true),
    body('The following manuscripts are referenced in Section 5 (Team Qualifications). Both are grounded in the PSISHIFT-Eva production dataset and are available to reviewers upon request. If the STRIDE portal supports supplementary attachments, both manuscripts will be included with the submission; otherwise they are available upon direct reviewer inquiry through the challenge administrators.'),
    body('1. Middleton, M. (2026). "The PSISHIFT Framework: Measuring Inference Coherence in Production AI Systems." Covers the coherence measurement model, the six-dimensional scoring methodology, and the PSISHIFT-Eva system architecture. Manuscript available upon reviewer request.'),
    body('2. Middleton, M. (2026). "PSISHIFT Behavioral Signaling: Extracting Correction Signals from Production LLM Interactions." Covers behavioral signal extraction from interaction logs, the correction-event labeling protocol, and statistical validation against the 6,742-interaction production dataset. Manuscript available upon reviewer request.'),
  ];

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: FONT, size: SIZE },
        },
      },
    },
    sections: [{
      properties: {
        page: {
          margin: { top: margin, right: margin, bottom: margin, left: margin },
        },
      },
      headers: {
        default: new Header({
          children: [new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [new TextRun({ text: 'STRIDE Ventures — AI Efficiency Challenge Application', font: FONT, size: SIZE_XS, color: COLOR_GRAY })],
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({
            children: [new TextRun({ text: 'PSISHIFT-Eva — STRIDE Ventures AI Efficiency Challenge — Confidential', font: FONT, size: SIZE_XS, color: COLOR_GRAY })],
          })],
        }),
      },
      children,
    }],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, 'PSISHIFT-Eva-STRIDE-Benchmarking-Concept-Paper.docx');
}
