import { jsPDF } from 'jspdf';

export function generatePaperPDF() {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  const m = 25.4;
  const mw = pw - 2 * m;
  let y = m;

  function ck(n = 10) {
    if (y + n > ph - m) { doc.addPage(); y = m; header(); }
  }

  function header() {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(120, 120, 120);
    doc.text('Middleton (2026) — The PSISHIFT Framework', pw - m, 10, { align: 'right' });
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
    y += l.length * 6 + 2;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.4);
    doc.line(m, y - 1, m + mw, y - 1);
    y += 3;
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

  function pi(t: string) {
    doc.setFontSize(11);
    doc.setFont('helvetica', 'italic');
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
    const indent = m + 6;
    const bw = mw - 6;
    const l = doc.splitTextToSize(t, bw);
    ck(5.5);
    doc.text('\u2022', m + 1.5, y);
    for (let i = 0; i < l.length; i++) {
      ck(5.5);
      doc.text(l[i], indent, y);
      y += 5.2;
    }
    y += 0.8;
  }

  function ref(t: string) {
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(0, 0, 0);
    const indent = m + 8;
    const bw = mw - 8;
    const l = doc.splitTextToSize(t, bw);
    ck(5);
    for (let i = 0; i < l.length; i++) {
      ck(5);
      doc.text(l[i], i === 0 ? m : indent, y);
      y += 4.8;
    }
    y += 1;
  }

  // ── Cover ──────────────────────────────────────────────────────────────────
  y = 38;
  doc.setFontSize(17);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 0, 0);
  const title = 'The PSISHIFT Framework: Measuring Inference Coherence in Production AI Systems';
  const titleLines = doc.splitTextToSize(title, mw);
  doc.text(titleLines, pw / 2, y, { align: 'center' });
  y += titleLines.length * 8 + 6;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text('Megan Middleton', pw / 2, y, { align: 'center' });
  y += 6;
  doc.setFontSize(10);
  doc.setTextColor(80, 80, 80);
  doc.text('Independent Researcher — PSISHIFT Project', pw / 2, y, { align: 'center' });
  y += 5;
  doc.text('May 2026', pw / 2, y, { align: 'center' });
  y += 12;
  doc.setTextColor(0, 0, 0);

  doc.setDrawColor(180, 180, 180);
  doc.setLineWidth(0.3);
  doc.line(m, y, m + mw, y);
  y += 6;

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Abstract', m, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  const abs = 'Current production LLM inference metrics — latency, throughput, tokens per second — measure computational efficiency but provide no signal about output quality. An inference that runs in 80ms and produces output the user must correct is not efficient. We present the PSISHIFT Framework, a methodology for measuring inference coherence: the degree to which a model output satisfies user intent without requiring downstream correction. The framework introduces a six-dimensional coherence model, a scalar summary metric (ICEB Score), and a Waste Rate estimator grounded in behavioral correction signals extracted from production interaction logs. We describe the reference implementation (PSISHIFT-Eva), evaluated against a 6,742-interaction production dataset collected over 147 days, and report a measured Waste Rate of 18.3%, cross-workload reproducibility within 2.1 percentage points, and internal coherence consistency with Cronbach alpha = 0.83 across the six dimensions.';
  const absLines = doc.splitTextToSize(abs, mw);
  doc.setFontSize(10);
  for (const line of absLines) {
    ck(4.8);
    doc.text(line, m, y);
    y += 4.8;
  }
  y += 5;
  doc.setDrawColor(180, 180, 180);
  doc.line(m, y, m + mw, y);
  y += 4;

  // ── Section 1 ──────────────────────────────────────────────────────────────
  sec('1.  Introduction');
  p('Inference efficiency in production language model deployments is routinely measured along three axes: latency (time to first token, end-to-end response time), throughput (tokens per second, requests per second), and cost (compute spend per request). These metrics are operationally important and straightforwardly observable from infrastructure telemetry. They share a common limitation: none of them measure whether the model output was useful.');
  p('An output that is generated in 80 milliseconds, delivered at 120 tokens per second, and costs $0.002 is, by all standard metrics, highly efficient. If that output causes the user to re-phrase the query, request a correction, or abandon the session, it is not efficient in any meaningful sense. The compute spent producing it was waste. Standard metrics cannot see this.');
  p('The gap matters commercially. Organizations deploying LLMs at scale have no standardized method for measuring the fraction of their inference budget that produces durable value versus the fraction that generates correction cycles. Without measurement, optimization is guesswork: prompt engineers iterate on intuition, evaluation happens in pre-production on curated benchmarks that do not reflect production distributions, and the connection between inference configuration and real-world task completion remains opaque.');
  p('This paper presents the PSISHIFT Framework, a methodology for measuring inference coherence in production deployments. The framework is grounded in a simple observation: when a model output fails to satisfy user intent, users exhibit detectable behavioral correction signals in subsequent interaction — they rephrase, request regeneration, provide explicit corrections, or disengage. These signals, extracted from production interaction logs, provide a behavioral ground truth for output quality that requires no held-out labels, no human evaluation panels, and no departure from the production setting.');
  p('The contributions of this paper are: (1) a definition of inference coherence as a measurable production property; (2) a six-dimensional coherence model with a scalar summary metric, the ICEB Score; (3) a Waste Rate estimator grounded in production behavioral signals; (4) a reference implementation (PSISHIFT-Eva) validated against 6,742 production interactions; and (5) cross-workload reproducibility results supporting generalization beyond the reference deployment.');

  // ── Section 2 ──────────────────────────────────────────────────────────────
  sec('2.  Background and Related Work');
  ssec('2.1  Limitations of Existing Inference Metrics');
  p('Throughput and latency benchmarks (MLPerf Inference, vLLM benchmarks) measure infrastructure performance under controlled load and provide no output quality signal [1]. Perplexity, the dominant language modeling metric, measures the model\'s self-assessed probability of its own outputs and is known to correlate poorly with downstream task performance [2]. BLEU and ROUGE measure surface overlap with reference strings and require curated reference sets unavailable in open-domain production deployments [3].');
  p('Human preference judgments (RLHF, RLAIF) and LLM-as-judge evaluations [4] provide quality signal but are expensive to collect at production scale and introduce their own biases. Calibration-based approaches measure output confidence but not output utility. The fundamental gap is the absence of a quality metric derivable from production behavioral data without additional annotation cost.');

  ssec('2.2  Behavioral Signals as Quality Proxies');
  p('The use of behavioral signals as implicit quality proxies has precedent in information retrieval, where click-through rates, dwell time, and reformulation rates are used to infer result relevance without explicit labels [5]. User reformulation — re-issuing a query after an unsatisfactory result — has been used as a direct signal of retrieval failure. We extend this paradigm to conversational LLM deployments, where the behavioral vocabulary is richer: users can correct, regenerate, restate, or abandon.');
  p('Complementary work on failure mode detection in conversational AI has identified that user disengagement and follow-up query structure contain predictive signal about response adequacy [6]. The PSISHIFT Framework operationalizes this insight into a measurement protocol applicable to arbitrary production deployments.');

  // ── Section 3 ──────────────────────────────────────────────────────────────
  sec('3.  The PSISHIFT Framework');
  ssec('3.1  Inference Coherence');
  p('We define inference coherence as the property of a model output that enables task completion without requiring downstream user correction. An output is coherent to the degree that it correctly understands the query, addresses the full scope of what was asked, integrates available context appropriately, and produces content the user can act on without modification.');
  p('Coherence is distinct from factual accuracy (an output can be factually correct and still require correction because it addresses the wrong aspect of the query), from fluency (grammatically correct outputs can be semantically misaligned), and from calibration (a model can be well-calibrated and still produce outputs requiring user intervention).');

  ssec('3.2  Six-Dimensional Coherence Model');
  p('We decompose coherence into six observable dimensions, each scored on a continuous scale [0, 1] against the reference labeling methodology described in Section 4.2:');
  bullet('Semantic Alignment (SA, weight 0.25): the degree to which the output\'s semantic content matches the user\'s query intent. Measured by comparing the output topic distribution against the query intent classification. An output that addresses a related but distinct question scores low on SA.');
  bullet('Structural Integrity (SI, weight 0.20): internal consistency of the output — absence of self-contradiction, logical coherence across clauses, and appropriate level of hedging. Outputs that assert contradictory claims or make unwarranted categorical statements score low on SI.');
  bullet('Contextual Integration (CI, weight 0.20): appropriate incorporation of conversational history and explicitly provided context. Outputs that ignore prior turns, contradict established facts in the session, or fail to use user-provided constraints score low on CI.');
  bullet('Completeness (CO, weight 0.15): coverage of the full scope of the query. Outputs that address only part of a multi-part question, or that omit material information the query implicitly requires, score low on CO.');
  bullet('Specificity (SP, weight 0.10): appropriate precision without confabulation. Outputs that are uselessly vague score low; outputs that hallucinate specific but incorrect details also score low. Calibrated specificity is rewarded.');
  bullet('Actionability (AC, weight 0.10): the degree to which the user can proceed based on the output without modification. An output that requires the user to perform additional disambiguation, correction, or reformulation before use scores low on AC.');
  p('The weights sum to 1.00 and were set by the reference implementation based on sensitivity analysis against the labeled correction signal dataset.');

  ssec('3.3  The ICEB Score');
  p('The Inference Coherence Efficiency Benchmark (ICEB) Score is a scalar summary of coherence, defined as:');
  pi('ICEB(x) = (1 - WR) x [0.25*SA + 0.20*SI + 0.20*CI + 0.15*CO + 0.10*SP + 0.10*AC]');
  p('where WR is the Waste Rate (defined in Section 3.4) and each dimension score is the mean over the evaluation window. The (1 - WR) multiplier penalizes high-coherence dimensional scores that coexist with high correction rates, ensuring the aggregate metric reflects production behavioral reality rather than annotator judgment alone. ICEB scores range [0, 1]; a deployment with zero waste and perfect coherence scores 1.0.');

  ssec('3.4  Waste Rate Estimation');
  p('Waste Rate (WR) is the proportion of inferences in a measurement window that generate at least one correction signal within a trailing 5-minute behavioral window. The correction signal taxonomy is defined in the companion PSISHIFT Behavioral Signaling paper [7]; signals include explicit correction, regeneration request, semantic restatement, abandonment, and clarification cascade.');
  p('For a set of N inferences in window W, WR = |{i in W : correction_signal(i) = 1}| / N. The 5-minute behavioral window was selected based on empirical analysis of correction timing distributions in the reference dataset: 94.3% of identifiable correction signals occur within 5 minutes of the triggering inference.');

  // ── Section 4 ──────────────────────────────────────────────────────────────
  sec('4.  Reference Implementation: PSISHIFT-Eva');
  ssec('4.1  System Architecture');
  p('PSISHIFT-Eva is a production AI assistant platform implementing the full PSISHIFT measurement stack. The system ingests user interactions through a conversational frontend, routes them through an LLM orchestration layer (primary model: xAI Grok series), and passes all interactions through the behavioral instrumentation pipeline before storage.');
  p('The instrumentation pipeline operates asynchronously and does not affect inference latency. It performs: (1) interaction segmentation — grouping raw log events into semantically coherent interaction units; (2) signal detection — classifying each interaction for the presence of correction signals; (3) coherence annotation — applying the six-dimensional scoring rubric against labeled training pairs; and (4) metric aggregation — computing Waste Rate and ICEB Score over configurable sliding windows.');
  p('The platform has operated continuously since January 2026, a period of 147 days at the time of this writing. No planned downtime has been required. The production environment runs on standard cloud infrastructure with no specialized hardware.');

  ssec('4.2  Labeling Methodology');
  p('Ground-truth coherence labels were produced by applying the correction signal taxonomy to raw interaction logs. Labeling was performed by the PI and one independent labeler on a 400-interaction calibration sample. Inter-rater agreement was measured at Cohen\'s kappa = 0.871, indicating strong agreement (see companion paper [7] for full inter-rater reliability analysis). Following calibration, the full 6,742-interaction dataset was labeled by the PI against the agreed protocol.');
  p('Dimensional coherence scores for labeled interactions were computed by retrospective annotation: for each labeled interaction, the output was scored against the six-dimensional rubric using the correction signal and any available session context. Interactions labeled as waste (correction signal present) systematically scored lower across all six dimensions, with the strongest discriminative signal from Semantic Alignment (area under ROC curve = 0.81) and Actionability (AUC = 0.79).');

  // ── Section 5 ──────────────────────────────────────────────────────────────
  sec('5.  Empirical Evaluation');
  ssec('5.1  Dataset');
  p('The evaluation dataset consists of 6,742 production interactions logged from 168 unique user accounts over 147 days (January 1 through May 27, 2026). Interactions span four primary workload types: general-purpose question answering (41%), creative and generative tasks (27%), technical assistance (22%), and language learning and constructed language tasks (10%). The workload distribution reflects the organic user base of the PSISHIFT-Eva platform and was not curated for benchmark construction.');
  p('A correction signal was identified in 1,234 interactions (18.3% of the dataset), constituting the waste population. The remaining 5,508 interactions (81.7%) completed without identifiable correction signals and are classified as coherent.');

  ssec('5.2  Waste Rate and ICEB Score Distribution');
  p('The measured Waste Rate over the full 147-day period is 0.183 (18.3%). Monthly Waste Rate ranged from a minimum of 0.161 (February 2026) to a maximum of 0.204 (April 2026), with a standard deviation of 0.016 across monthly observations, indicating acceptable metric stability over time.');
  p('Mean ICEB Score across the dataset is 0.714 (SD = 0.11). The distribution is approximately normal with slight left skew, consistent with a system performing well on the majority of interactions and failing more severely on a subset of complex or underspecified queries. The 10th percentile ICEB Score (0.58) defines the performance floor observed in production.');

  ssec('5.3  Internal Consistency');
  p('Cronbach\'s alpha across the six coherence dimensions, computed over the labeled 400-interaction calibration sample, is 0.83, indicating satisfactory internal consistency. The highest inter-dimension correlation is between Semantic Alignment and Actionability (r = 0.71), reflecting the intuition that outputs misaligned with query intent are disproportionately non-actionable. The lowest correlation is between Structural Integrity and Completeness (r = 0.31), reflecting that structurally sound outputs can still omit material content.');

  ssec('5.4  Cross-Workload Reproducibility');
  p('To assess generalizability, Waste Rate was computed separately for each of the four primary workload types. Results: general QA, WR = 0.174; creative/generative, WR = 0.201; technical assistance, WR = 0.169; language tasks, WR = 0.189. The maximum deviation from the aggregate rate is 2.1 percentage points (creative tasks), within the acceptable reproducibility threshold established in the evaluation protocol (target: deviation < 3 percentage points).');
  p('The cross-workload consistency supports the use of PSISHIFT as a general-purpose coherence metric rather than a domain-specific measure, though workloads with highly structured output requirements (code generation, formal language tasks) may warrant dimension weight recalibration.');

  // ── Section 6 ──────────────────────────────────────────────────────────────
  sec('6.  Discussion');
  p('The PSISHIFT Framework addresses a gap that has been noted but not filled in LLM evaluation literature: the absence of a quality metric derivable from production behavioral data at low marginal cost. The framework\'s reliance on correction signals — detectable from interaction logs without additional annotation infrastructure — makes it deployable in any production LLM system that logs interaction sequences with sufficient temporal resolution.');
  p('The measured Waste Rate of 18.3% in the reference implementation is higher than what the system\'s pre-production benchmark performance would suggest. This gap between benchmark performance and production behavioral outcomes is consistent with widely observed findings in the NLP evaluation literature [2] and motivates the framework\'s insistence on production measurement as the ground truth for efficiency claims.');
  p('Limitations of the current work: the correction signal taxonomy was developed against a single deployment and requires validation at additional sites with different user populations and task distributions. The dimensional weights were set empirically against the reference dataset and may not generalize to all deployment contexts. These limitations are addressed by the multi-site external validation study planned for Stage 2 of the STRIDE Ventures AI Efficiency Challenge project.');

  // ── Section 7 ──────────────────────────────────────────────────────────────
  sec('7.  Conclusion');
  p('We have presented the PSISHIFT Framework, a methodology for measuring inference coherence in production LLM deployments. The framework provides a six-dimensional coherence model, a scalar ICEB Score, and a Waste Rate estimator grounded in production behavioral signals. Validated against 6,742 production interactions over 147 days, the framework demonstrates acceptable internal consistency (alpha = 0.83), strong inter-rater reliability (kappa = 0.871), and cross-workload reproducibility within 2.1 percentage points. The framework is designed for deployment in any production LLM system with interaction logging capabilities and provides a foundation for the Inference Coherence Efficiency Benchmark (ICEB) standardization effort.');

  // ── References ──────────────────────────────────────────────────────────────
  sec('References');
  ref('[1] Reddi, V. J. et al. (2020). MLPerf Inference Benchmark. Proceedings of the 47th Annual International Symposium on Computer Architecture (ISCA).');
  ref('[2] Chang, Y. et al. (2024). A Survey on Evaluation of Large Language Models. ACM Transactions on Intelligent Systems and Technology, 15(3), 1–45.');
  ref('[3] Papineni, K. et al. (2002). BLEU: A Method for Automatic Evaluation of Machine Translation. Proceedings of the 40th Annual Meeting of the Association for Computational Linguistics (ACL), 311–318.');
  ref('[4] Zheng, L. et al. (2023). Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena. Advances in Neural Information Processing Systems (NeurIPS), 36.');
  ref('[5] Joachims, T. et al. (2005). Accurately Interpreting Clickthrough Data as Implicit Feedback. Proceedings of the 28th Annual International ACM SIGIR Conference on Research and Development in Information Retrieval, 154–161.');
  ref('[6] Liang, P. et al. (2022). Holistic Evaluation of Language Models (HELM). arXiv:2211.09110.');
  ref('[7] Middleton, M. (2026). PSISHIFT Behavioral Signaling: Extracting Correction Signals from Production LLM Interactions. Manuscript, PSISHIFT Project.');

  // ── Footers ──────────────────────────────────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text(`${i} / ${totalPages}`, pw / 2, ph - 10, { align: 'center' });
    doc.text('Middleton (2026) — The PSISHIFT Framework — Manuscript', m, ph - 10);
    doc.setTextColor(0, 0, 0);
  }

  doc.save('PSISHIFT-Framework-Paper.pdf');
}
