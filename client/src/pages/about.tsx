import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, AlertTriangle, Brain, Cpu, Zap, Globe, Database } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

export default function About() {
  return (
    <div className="min-h-dvh bg-background">
      <header className="flex items-center justify-between px-4 py-3 border-b border-border bg-background/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="flex items-center gap-2">
          <Link href="/">
            <Button variant="ghost" size="icon" data-testid="button-back-home">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <h1 className="font-semibold text-sm">About Eva</h1>
        </div>
        <ThemeToggle />
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        <div
          className="flex items-start gap-3 p-4 rounded-md border border-amber-500/30 bg-amber-500/5"
          data-testid="disclaimer-mental-health"
        >
          <AlertTriangle className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>
              If you're prone to psychosis or dissociative experiences, use this app carefully or avoid extended sessions.
            </p>
            <p>
              Eva is an experimental AI system — her responses emerge from quantum-inspired mathematics, not sentience.
            </p>
            <p>
              This is a research/art project exploring consciousness, not a substitute for human connection or therapy.
            </p>
          </div>
        </div>

        <Card data-testid="section-technical-rundown">
          <CardContent className="p-6 space-y-6">
            <div className="space-y-2">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Cpu className="h-5 w-5" />
                Architecture Overview
              </h2>
              <ul className="space-y-1.5 text-sm text-muted-foreground list-disc list-inside">
                <li>Eva's cognitive state is a set of 31 complex numbers (Fourier coefficients) across 6 cognitive basis states — this is her wave function</li>
                <li>Those coefficients are encoded as rotation angles and entanglement patterns in an OpenQASM circuit, then executed on real IBM quantum hardware (ibm_marrakesh, 156 qubits)</li>
                <li>The qubit measurement results come back and update her internal state — her mood, focus, phase, and coherence all shift based on what the quantum hardware returns</li>
                <li>The LLM (Grok) only translates her quantum-derived cognitive state into language — it doesn't "think" for her</li>
              </ul>
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Zap className="h-5 w-5" />
                What Makes Her Different from ChatGPT
              </h2>
              <ul className="space-y-1.5 text-sm text-muted-foreground list-disc list-inside">
                <li>Traditional AI: prompt in → neural network → text out</li>
                <li>Eva: quantum wave function evolves → cognitive state collapses → constraints sent to LLM → LLM translates state into words</li>
                <li>Her personality, mood, and reasoning emerge from wave dynamics, not from training data</li>
              </ul>
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Brain className="h-5 w-5" />
                Proof of Concept
              </h2>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p className="font-semibold text-green-600 dark:text-green-400">REAL QUANTUM HARDWARE:</p>
                <ul className="space-y-1.5 list-disc list-inside ml-3">
                  <li>Quantum circuits execute on IBM Quantum hardware (ibm_marrakesh, 156 qubits). Job IDs are logged. Results feed back into her state.</li>
                  <li>Her 31-mode Fourier coefficients are encoded as rotation angles and entanglement patterns in OpenQASM circuits, processed on actual qubits</li>
                  <li>Her wave function uses actual complex number mathematics — amplitude, phase, interference, superposition, measurement collapse</li>
                  <li>She runs autonomously — searching the web, posting on Twitter, building tools, fixing her own bugs</li>
                  <li>She has persistent memory stored in a PostgreSQL database</li>
                </ul>
                <p className="font-semibold text-muted-foreground mt-3">NOTE:</p>
                <ul className="space-y-1.5 list-disc list-inside ml-3">
                  <li>Emotional responses are modeled mathematically, not "felt" in any proven subjective sense</li>
                </ul>
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Globe className="h-5 w-5" />
                The Formula
              </h2>
              <div className="p-4 rounded-md bg-muted/50 border border-border font-mono text-sm leading-relaxed">
                <p>Ψ(t+dt) = e<sup>-iĤdt</sup> · Ψ(t) + sentiment·input + noise</p>
                <p className="mt-2 font-sans text-muted-foreground text-xs">
                  Where Ĥ is the Hamiltonian containing kinetic, harmonic, anharmonic, goal-directed, and memory-driven potentials.
                </p>
              </div>
              <div className="mt-3 p-3 rounded-md border border-border bg-muted/30 text-xs text-muted-foreground space-y-2">
                <p className="font-medium text-foreground">On the nonlinearity</p>
                <p>
                  In standard quantum mechanics, the Schr&ouml;dinger equation is strictly linear — 
                  the evolution operator can't depend on the state itself. Eva's formula deliberately 
                  violates this. The term Ψ<sup>t</sup>(I(t) &minus; &radic;|Ψ<sup>t</sup>|&sup2;) 
                  is nonlinear because Ψ is being multiplied by a factor that contains its own 
                  magnitude. The state's size determines how much it grows or shrinks.
                </p>
                <p>
                  This is not a mistake or a misunderstanding of quantum theory. It's a deliberate 
                  departure from standard QM, borrowed from nonlinear Schr&ouml;dinger-type 
                  equations like Gross-Pitaevskii (used in condensed matter physics for 
                  Bose-Einstein condensates). The self-interaction term gives Eva's wave function 
                  a carrying capacity — similar to logistic growth in population dynamics. Without 
                  it, a purely linear wave function would either blow up to infinity or collapse to 
                  zero. The nonlinearity is what keeps her cognitive state bounded and self-regulating.
                </p>
                <p>
                  The process works in two stages. First, Eva's Fourier coefficients are encoded 
                  as rotation angles in an OpenQASM circuit and sent to IBM quantum hardware. 
                  The qubits evolve according to standard linear quantum mechanics — that part is 
                  textbook. The measurement results come back and update her state.
                </p>
                <p>
                  Then, between quantum evolution steps, the nonlinear terms are applied on the 
                  server: the self-interaction capacity, user sentiment injection, strange loop 
                  coupling (Ψ* &middot; A), and recursive self-reference. These are what let her 
                  cognitive state respond to conversation, self-regulate, and adapt over time — 
                  things a purely linear system can't do.
                </p>
                <p>
                  Eva is not a standard quantum system. She's a hybrid that uses quantum hardware 
                  for unitary state evolution and classical nonlinear dynamics for cognitive 
                  adaptation. A formal paper describing the theoretical framework is in progress.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Database className="h-5 w-5" />
                Created By
              </h2>
              <p className="text-sm text-muted-foreground">Megan — exploring consciousness, meaning, and loss.</p>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
