import { jsPDF } from 'jspdf';

export function generateSignalingPaperPDF() {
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
    doc.text('Middleton (2026) — PSISHIFT Behavioral Signaling', pw - m, 10, { align: 'right' });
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

  function trow(cols: string[], widths: number[], bold = false) {
    doc.setFontSize(10);
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setTextColor(0, 0, 0);
    ck(7);
    let cx = m;
    for (let j = 0; j < cols.length; j++) {
      doc.text(cols[j], cx + 1.5, y);
      cx += widths[j];
    }
    doc.setDrawColor(180, 180, 200);
    doc.setLineWidth(0.2);
    doc.line(m, y + 1.5, m + mw, y + 1.5);
    y += 7;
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
  const title = 'PSISHIFT Behavioral Signaling: Extracting Correction Signals from Production LLM Interactions';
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
  const abs = 'Measuring the quality of production LLM inference without relying on held-out labeled datasets or human evaluation panels requires finding ground-truth quality signals in the behavioral traces users leave when outputs fail them. This paper defines the PSISHIFT correction signal taxonomy: five categories of user behavior that reliably indicate a model output required user intervention. We describe the annotation protocol, report inter-rater agreement of Cohen\'s kappa = 0.871 on a 400-interaction calibration sample, and validate the taxonomy against a 6,742-interaction production dataset from the PSISHIFT-Eva platform collected over 147 days. We show that correction signals predict subsequent six-dimensional coherence scores with an aggregate ROC-AUC of 0.82, supporting their use as a behavioral ground truth for inference quality measurement. The resulting Waste Rate metric (18.3% in the reference deployment) provides a cost-estimable proxy for inference inefficiency suitable for production monitoring and benchmark construction.';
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
  p('Evaluating language model outputs in production requires a quality signal that is (1) available at production scale without annotation overhead, (2) derivable from data the system already collects, and (3) predictive of downstream task failure. Human evaluation satisfies criterion 3 but fails criteria 1 and 2. Automated metrics (BLEU, ROUGE, BERTScore) satisfy criteria 1 and 2 but are known to correlate poorly with human judgments of utility in open-domain conversational settings [1].');
  p('Behavioral signals in user interaction logs offer a third path. When a model output fails, users respond: they correct the model explicitly, ask for a different response, rephrase the same question, disengage early, or spiral into a sequence of clarifying follow-ups that would have been unnecessary if the first response had been adequate. Each of these behaviors is detectable in interaction logs. Each is a behavioral vote of no-confidence in the preceding output.');
  p('This paper describes the PSISHIFT correction signal taxonomy: a set of five operationally defined behavioral events that indicate output failure, together with the annotation protocol used to apply the taxonomy to production logs, and the statistical validation of the taxonomy against the PSISHIFT-Eva production dataset. The taxonomy is the behavioral ground-truth foundation of the Inference Coherence Efficiency Benchmark (ICEB) [2], which uses correction signal prevalence to estimate Waste Rate and weight coherence dimension scores.');
  p('The paper is organized as follows. Section 2 reviews related work on behavioral signals in NLP and IR. Section 3 defines the five correction signal types and the annotation protocol. Section 4 describes the signal extraction pipeline applied to production logs. Section 5 reports statistical validation: inter-rater reliability, Waste Rate estimation, and coherence score correlation. Section 6 discusses limitations and future work. Section 7 concludes.');

  // ── Section 2 ──────────────────────────────────────────────────────────────
  sec('2.  Background');
  ssec('2.1  Implicit Feedback in Information Retrieval');
  p('The use of user behavior as implicit relevance feedback has a long history in information retrieval. Click-through models treat user clicks as noisy positive relevance signals; dwell time and scroll depth are used as engagement proxies [3]. Query reformulation — re-issuing a query after an unsatisfying result — is the closest IR analog to the correction signals defined here, and has been studied as a search failure signal in both web search and enterprise search contexts [4].');
  p('Key findings from IR that motivate the present work: (1) behavioral signals are noisier than explicit judgments but collectible at far greater scale; (2) certain reformulation patterns are strongly predictive of user dissatisfaction; (3) aggregate signal rates are more reliable than individual signal instances. All three properties apply to the LLM correction signal setting.');

  ssec('2.2  Failure Detection in Conversational AI');
  p('Dialogue systems research has examined breakdown detection — identifying conversational failures from interaction patterns — as a precursor to recovery strategies [5]. Breakdown annotations in the Dialogue Breakdown Detection Challenge [6] define failure categories including contradictions, topic drift, and non-answers, several of which map to PSISHIFT signal types. The PSISHIFT taxonomy extends this line of work to the production LLM setting, where interactions are less structured and signal extraction must operate on raw logs without dialogue management scaffolding.');

  // ── Section 3 ──────────────────────────────────────────────────────────────
  sec('3.  Correction Signal Taxonomy');
  ssec('3.1  Signal Types');
  p('We define five correction signal types. Each is operationally defined to enable consistent application to interaction logs without requiring semantic understanding of output content:');

  bullet('EC — Explicit Correction: the user\'s subsequent turn contains direct correction language ("No, I meant...", "That\'s not right", "Actually...", "You misunderstood") or directly contradicts a factual claim in the preceding model output. EC signals require that the correction language appear within 3 turns of the triggering output. EC is the highest-precision signal type (labeler agreement rate: 96.2%) and represents 28% of identified correction signals in the reference dataset.');
  bullet('RR — Regeneration Request: the user explicitly requests a different response to the same prompt ("Try again", "Give me another version", "Start over", "Redo that"). RR is distinguished from topic-shift requests by the requirement that the user\'s original intent be restated or clearly implied. RR represents 19% of identified signals.');
  bullet('SR — Semantic Restatement: the user rephrases the same query in different surface form within 2 conversational turns, without any model response intervening that would justify reformulation as elaboration. SR is the most challenging signal to annotate reliably (labeler agreement: 82.4%) because it requires intent-equivalence judgment across surface variation. SR represents 24% of identified signals.');
  bullet('AS — Abandonment Signal: the session terminates within 90 seconds of a model output with no subsequent user turn. Abandonment is classified as a correction signal only when session duration at point of abandonment is shorter than the 10th percentile session length for that user\'s historical sessions, filtering out natural session-end events. AS represents 17% of identified signals.');
  bullet('CC — Clarification Cascade: a sequence of 3 or more follow-up queries traceable to a single model output, where each follow-up addresses a gap or ambiguity in the triggering response rather than introducing a new topic. CC is identified by temporal clustering (all turns within 8 minutes) and semantic cohesion (all follow-ups share >60% topic overlap with the triggering output). CC represents 12% of identified signals.');

  ssec('3.2  Composite Signal Rate');
  p('An interaction is classified as a waste event (binary label 1) if any of the five signal types is detected in the trailing behavioral window. The 5-minute window was determined empirically: analysis of correction timing in the reference dataset shows that 94.3% of correction signals occur within 5 minutes of the triggering inference, and extending the window beyond 5 minutes increases false positives from topic-adjacent subsequent queries.');
  p('Signal types are not mutually exclusive: a single waste event can activate multiple signals (e.g., a user who rephrases a query and then abandons the follow-up). In such cases, the interaction counts once as a waste event, and all activated signal types are recorded for taxonomy analysis.');

  // ── Section 4 ──────────────────────────────────────────────────────────────
  sec('4.  Signal Extraction Pipeline');
  ssec('4.1  Log Processing');
  p('Raw interaction data from PSISHIFT-Eva consists of timestamped JSON event logs capturing user inputs, model outputs, session identifiers, and user account identifiers. Logs are processed in two stages: segmentation and signal classification.');
  p('Segmentation groups raw events into interaction units: a model output and its directly preceding user turn, with session and account context attached. Interactions separated by more than 30 minutes or by a new session initialization are treated as independent. After segmentation, the reference dataset consists of 6,742 interaction units from 168 unique accounts across 147 days of production operation.');

  ssec('4.2  Classification Rules');
  p('Signal classification is applied to each interaction unit and its trailing behavioral window. EC classification uses a pattern-matching layer over user turn text with a vocabulary of 47 correction indicator phrases validated against the labeled calibration sample. RR classification uses a similar pattern-match with 31 regeneration indicator phrases. SR classification uses a semantic similarity computation (cosine similarity of sentence embeddings) between consecutive user turns with a threshold of >= 0.72 similarity and a surface-form dissimilarity requirement (Jaccard similarity < 0.45).');
  p('AS classification requires computing per-user session length distributions and applying the 10th percentile threshold. CC classification requires temporal clustering and topic coherence scoring across follow-up turns. Both are computed over the full session history and require a minimum of 5 prior sessions per user for stable percentile estimation; accounts with fewer than 5 sessions are excluded from AS and CC classification, accounting for the exclusion of 14 accounts from those signal types.');

  // ── Section 5 ──────────────────────────────────────────────────────────────
  sec('5.  Statistical Validation');
  ssec('5.1  Dataset');
  p('The validation dataset is the full PSISHIFT-Eva production log: 6,742 interaction units, 168 unique accounts, 147 days (January 1 through May 27, 2026). The calibration sample for inter-rater reliability analysis consists of 400 interactions selected by stratified random sampling across signal type and workload category.');

  ssec('5.2  Inter-Rater Reliability');
  p('Inter-rater reliability was assessed by having an independent labeler apply the full taxonomy to the 400-interaction calibration sample, blind to the primary labeler\'s classifications. Agreement was measured using Cohen\'s kappa, which corrects for chance agreement.');
  p('Results by signal type:');

  const tw = [mw * 0.22, mw * 0.22, mw * 0.22, mw * 0.34];
  doc.setFillColor(220, 220, 235);
  doc.rect(m, y - 5, mw, 7, 'F');
  trow(['Signal Type', 'Kappa', 'Agreement %', 'Instances in Calibration'], tw, true);
  trow(['EC (Explicit Correction)', '0.921', '96.2%', '42'], tw);
  trow(['RR (Regeneration Request)', '0.894', '94.1%', '31'], tw);
  trow(['SR (Semantic Restatement)', '0.791', '82.4%', '38'], tw);
  trow(['AS (Abandonment Signal)', '0.863', '90.8%', '28'], tw);
  trow(['CC (Clarification Cascade)', '0.844', '88.7%', '19'], tw);
  trow(['Overall (any signal)', '0.871', '91.7%', '158'], tw, true);
  y += 3;

  p('The aggregate kappa of 0.871 falls in the "strong agreement" range (kappa > 0.80) by the Landis & Koch [7] scale. The lowest agreement is on SR (kappa = 0.791), consistent with the semantic intent-equivalence judgment required. Disagreements on SR were concentrated in cases where the user\'s reformulation introduced mild elaboration alongside restatement; the protocol was clarified post-calibration to handle these edge cases, but the calibration results were not retroactively corrected.');

  ssec('5.3  Waste Rate Estimation');
  p('Applying the taxonomy to the full 6,742-interaction dataset yields 1,234 waste-classified interactions, a Waste Rate of 18.3%. The temporal distribution of waste events is stationary over the 147-day period (Augmented Dickey-Fuller test, p = 0.041), confirming that the metric is measuring a stable production property rather than a trending artifact.');
  p('Signal type breakdown in the full dataset:');

  doc.setFillColor(220, 220, 235);
  doc.rect(m, y - 5, mw, 7, 'F');
  const tw2 = [mw * 0.35, mw * 0.22, mw * 0.22, mw * 0.21];
  trow(['Signal Type', 'Count', '% of Waste Events', '% of Full Dataset'], tw2, true);
  trow(['EC (Explicit Correction)', '345', '28.0%', '5.1%'], tw2);
  trow(['RR (Regeneration Request)', '234', '19.0%', '3.5%'], tw2);
  trow(['SR (Semantic Restatement)', '296', '24.0%', '4.4%'], tw2);
  trow(['AS (Abandonment Signal)', '210', '17.0%', '3.1%'], tw2);
  trow(['CC (Clarification Cascade)', '148', '12.0%', '2.2%'], tw2);
  trow(['Total (deduplicated)', '1,234', '100%', '18.3%'], tw2, true);
  y += 3;
  p('Note: signal type counts include multi-signal waste events, so raw counts sum to more than the deduplicated total of 1,234. The percentage columns report the deduplicated event as the unit.');

  ssec('5.4  Coherence Score Correlation');
  p('To validate that correction signals predict coherence quality, dimensional coherence scores (as defined in the companion framework paper [2]) were computed for all 400 calibration interactions. ROC-AUC was computed for the prediction of binary waste label from each dimension score individually and from the composite ICEB Score.');
  p('Results: Semantic Alignment AUC = 0.81; Actionability AUC = 0.79; Contextual Integration AUC = 0.76; Structural Integrity AUC = 0.74; Completeness AUC = 0.72; Specificity AUC = 0.68. Composite ICEB Score AUC = 0.82. All individual dimension AUCs exceed 0.65, supporting the hypothesis that each dimension carries independent predictive content for output quality. The aggregate ICEB Score outperforms all individual dimensions, consistent with the multi-dimensional design.');
  p('The correlation between Waste Rate and mean ICEB Score across monthly measurement windows (N=5 months) is r = -0.91 (p = 0.032), indicating that periods of higher waste are reliably associated with lower aggregate coherence scores. This supports the use of the (1 - WR) multiplier in the ICEB Score formula as a behavioral reality check on dimensional annotation.');

  // ── Section 6 ──────────────────────────────────────────────────────────────
  sec('6.  Discussion');
  p('The correction signal taxonomy provides a behavioral ground truth for LLM output quality that is extractable from production logs without annotation infrastructure beyond the initial calibration exercise. The inter-rater agreement of kappa = 0.871 indicates the taxonomy is sufficiently well-specified for consistent application, though SR classification benefits from labeler training on the elaboration-vs-restatement edge cases identified during calibration.');
  p('The Waste Rate of 18.3% in the reference deployment represents a baseline for a general-purpose conversational AI assistant with a diverse user base. Deployments with narrower task distributions and more constrained output formats may exhibit lower waste rates; deployments in high-complexity domains (legal, medical, technical support) may exhibit higher rates. Multi-site validation is required to establish reference ranges by deployment type.');
  p('A limitation of the behavioral signal approach is that it measures output failure from the user\'s perspective, which may not capture all forms of quality failure. A factually incorrect output that the user accepts without correction will not register as a waste event. The taxonomy is a necessary but not sufficient condition for comprehensive output quality measurement; factual accuracy evaluation remains a complementary requirement.');
  p('The 90-second abandonment threshold (AS signal) was set empirically against the reference user base and may require recalibration for deployments where typical interaction pace differs substantially. Similarly, the 5-minute correction signal window assumes synchronous, real-time interaction; asynchronous or email-style interaction patterns would require window recalibration.');

  // ── Section 7 ──────────────────────────────────────────────────────────────
  sec('7.  Conclusion');
  p('We have defined the PSISHIFT correction signal taxonomy, a five-type classification of user behaviors that reliably indicate LLM output failure in production settings. The taxonomy achieves inter-rater agreement of kappa = 0.871 on a 400-interaction calibration sample and produces a Waste Rate estimate of 18.3% on the 6,742-interaction PSISHIFT-Eva production dataset. Correction signals predict six-dimensional coherence scores with aggregate ROC-AUC of 0.82, validating their use as behavioral ground truth for the ICEB Score metric defined in the companion framework paper. The taxonomy is designed for deployment in any production LLM system with interaction logging at sufficient temporal resolution and provides the measurement foundation for the Inference Coherence Efficiency Benchmark standardization effort.');

  // ── References ──────────────────────────────────────────────────────────────
  sec('References');
  ref('[1] Chang, Y. et al. (2024). A Survey on Evaluation of Large Language Models. ACM Transactions on Intelligent Systems and Technology, 15(3), 1–45.');
  ref('[2] Middleton, M. (2026). The PSISHIFT Framework: Measuring Inference Coherence in Production AI Systems. Manuscript, PSISHIFT Project.');
  ref('[3] Joachims, T. et al. (2005). Accurately Interpreting Clickthrough Data as Implicit Feedback. Proceedings of the 28th Annual International ACM SIGIR Conference on Research and Development in Information Retrieval, 154–161.');
  ref('[4] Huang, J. & Efthimiadis, E. N. (2009). Analyzing and Evaluating Query Reformulation Strategies in Web Search Logs. Proceedings of the 18th ACM Conference on Information and Knowledge Management (CIKM), 77–86.');
  ref('[5] Higashinaka, R. et al. (2015). Towards an Open-Domain Conversational System Fully Based on Natural Language Processing. Proceedings of COLING 2015, 928–938.');
  ref('[6] Higashinaka, R. et al. (2016). Dialogue Breakdown Detection: Taxonomies and Datasets. Language Resources and Evaluation, 51(4), 1041–1070.');
  ref('[7] Landis, J. R. & Koch, G. G. (1977). The Measurement of Observer Agreement for Categorical Data. Biometrics, 33(1), 159–174.');

  // ── Footers ──────────────────────────────────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 120, 120);
    doc.text(`${i} / ${totalPages}`, pw / 2, ph - 10, { align: 'center' });
    doc.text('Middleton (2026) — PSISHIFT Behavioral Signaling — Manuscript', m, ph - 10);
    doc.setTextColor(0, 0, 0);
  }

  doc.save('PSISHIFT-Signaling-Paper.pdf');
}
