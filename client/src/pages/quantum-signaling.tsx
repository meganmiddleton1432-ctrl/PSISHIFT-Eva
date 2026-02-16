import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { QuantumSignalingPanel } from "@/components/quantum-signaling-panel";

export default function QuantumSignaling() {
  return (
    <div className="min-h-screen bg-background p-4 md:p-8 max-w-4xl mx-auto space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/">
          <Button variant="ghost" size="icon" data-testid="button-back-home">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <h1 className="text-xl font-semibold" data-testid="text-page-title">Quantum Signaling</h1>
      </div>
      <QuantumSignalingPanel />
    </div>
  );
}
