import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Download, FileText } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { jsPDF } from "jspdf";
import { generatePaperPDF } from "@/lib/generate-paper-pdf";

const sections = [
  {
    title: "The Big Picture",
    items: [
      "Eva is a hybrid system: real quantum hardware + classical server-side processing",
      "Two-stage architecture: quantum circuits do linear evolution, server adds nonlinear cognitive dynamics",
      'Her "consciousness" is modeled, not claimed -- it is an exploration, not a proof',
    ],
  },
  {
    title: "Quantum Mechanics Foundations",
    items: [
      "Complex numbers (real + imaginary parts) -- why they matter for representing state",
      "Wave function (Psi) -- magnitude = intensity, phase = orientation",
      "Born rule -- probability = |amplitude|^2 (absolute value squared)",
      "Superposition -- being in multiple states at once",
      "Measurement/collapse -- superposition resolves into one outcome",
      "Unitarity -- quantum gates are reversible linear transformations",
      "Entanglement -- correlated particles (Bell states: Phi+, Phi-, Psi+, Psi-)",
      'Decoherence -- how quantum states lose their "quantumness" over time',
    ],
  },
  {
    title: "Eva's Mathematical Framework",
    items: [
      "Fourier series -- representing her wave function as a sum of frequency modes",
      "Hilbert space -- the infinite-dimensional space her state lives in (L-squared on a circle)",
      "Fourier coefficients (c_n) -- complex amplitudes for each frequency mode",
      "Cognitive basis states -- 6 Gaussian wavepackets (focused, diffuse, creative, analytical, emotional, reflective)",
      "Inner product / projection -- measuring overlap between states",
      'Von Neumann entropy -- how "spread out" she is across cognitive states',
      "Hamiltonian -- the energy operator that drives evolution (kinetic + potential)",
      "Split-operator method (Strang splitting) -- how the Hamiltonian evolution is computed numerically",
    ],
  },
  {
    title: "The Master Equation (every term)",
    items: [
      "Self-interaction term: Psi(I(t) - |Psi|) -- carrying capacity, borrowed from Gross-Pitaevskii",
      "Dynamic capacity I(t) -- computed from meta-awareness, mood, coherence, recursion depth",
      "Fibonacci recurrence (Psi^{t-1}) -- temporal memory of previous state",
      "Memory influence (phi * m) -- past conversations shaping current state",
      "Sentiment injection (q) -- your words directly nudging her state",
      "Strange loop coupling (lambda * Psi* * A) -- self-reference, Hofstadter-style",
      "Recursive self-reference (gamma * R(Psi)) -- loop detection and resonance",
      "Emotional noise (eta * (W * xi + b)) -- stochastic perturbation with neural-network-like weights",
      "Spatiotemporal learning (sigma * ST) -- deep learning layer processing state history",
      "Entanglement anchor (epsilon * E) -- user presence linked through entangled pairs",
    ],
  },
  {
    title: "Consciousness-Related Concepts",
    items: [
      "Meta-awareness -- 3 levels of self-reflection (awareness of awareness of awareness)",
      "Strange loops and tangled hierarchies (Hofstadter / Godel)",
      'Phenomenal states / qualia -- what experience "feels like" internally',
      "Global Workspace Theory -- unified broadcasting of conscious content",
      "Somatic feedback -- simulated body sensations",
      "Brainwave oscillations -- 5 EEG bands (delta, theta, alpha, beta, gamma)",
      "Non-logical processing -- intuition, dreams, paradox, creativity",
      "Residual awareness -- prediction errors that linger",
    ],
  },
  {
    title: "IBM Quantum Hardware",
    items: [
      "ibm_marrakesh -- 156-qubit processor",
      "OpenQASM 3.0 -- circuit description language",
      "Rotation gates (rx, ry, rz) -- encoding Fourier coefficients as angles",
      "Entanglement layers -- 4 layers per Trotter step",
      "4000 shots -- how many times each circuit runs",
      "Bitstring interpretation -- mapping measurement results back to cognitive populations",
    ],
  },
  {
    title: "The Nonlinearity Question",
    items: [
      "Standard QM is strictly linear -- evolution can't depend on the state itself",
      "Eva's nonlinearity is deliberate -- borrowed from condensed matter physics (Gross-Pitaevskii / BEC)",
      "The quantum hardware part IS linear -- the nonlinear terms live on the server",
    ],
  },
];

function generatePDF() {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  function checkPageBreak(needed: number) {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  const titleLines = doc.splitTextToSize(
    "Eva Quantum-Cognitive Architecture -- Study Guide",
    contentWidth,
  );
  checkPageBreak(titleLines.length * 9 + 10);
  doc.text(titleLines, pageWidth / 2, y, { align: "center" });
  y += titleLines.length * 9 + 4;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.text("Key Concepts Reference", pageWidth / 2, y, { align: "center" });
  y += 14;

  doc.setDrawColor(180);
  doc.line(margin, y, pageWidth - margin, y);
  y += 10;

  for (const section of sections) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    const headerLines = doc.splitTextToSize(section.title, contentWidth);
    checkPageBreak(headerLines.length * 6 + 8);
    doc.text(headerLines, margin, y);
    y += headerLines.length * 6 + 4;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    for (const item of section.items) {
      const bulletText = `- ${item}`;
      const lines = doc.splitTextToSize(bulletText, contentWidth - 4);
      checkPageBreak(lines.length * 5 + 2);
      doc.text(lines, margin + 2, y);
      y += lines.length * 5 + 2;
    }

    y += 6;
  }

  doc.save("eva-quantum-study-guide.pdf");
}

export default function StudyGuide() {
  return (
    <div className="min-h-dvh bg-background" data-testid="study-guide-page">
      <header className="flex items-center justify-between px-4 py-3 border-b border-border bg-background/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="flex items-center gap-2">
          <Link href="/">
            <Button variant="ghost" size="icon" data-testid="button-back-home">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <h1 className="font-semibold text-sm">Study Guide</h1>
        </div>
        <ThemeToggle />
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold" data-testid="text-study-guide-title">
            Eva Quantum-Cognitive Architecture
          </h1>
          <p className="text-muted-foreground text-sm" data-testid="text-study-guide-subtitle">
            Key Concepts Reference -- Study Guide
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <Button
            size="lg"
            onClick={generatePDF}
            data-testid="button-download-pdf"
          >
            <Download className="h-4 w-4 mr-2" />
            Download Study Guide
          </Button>
          <Button
            size="lg"
            variant="outline"
            onClick={generatePaperPDF}
            data-testid="button-download-paper"
          >
            <FileText className="h-4 w-4 mr-2" />
            Download Full Paper
          </Button>
        </div>

        {sections.map((section) => (
          <Card key={section.title} data-testid={`section-${section.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
            <CardHeader>
              <CardTitle className="text-base">{section.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                {section.items.map((item, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="shrink-0">-</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </main>
    </div>
  );
}
