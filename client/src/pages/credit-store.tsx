import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Zap, ArrowLeft, Check, Loader2, ShieldCheck, Share2, Gift, Mail, KeyRound } from "lucide-react";
import { Link } from "wouter";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface CreditPackage {
  id: string;
  credits: number;
  price: string;
  label: string;
}

interface AccessStatus {
  hasAccess: boolean;
  isAdmin: boolean;
  freeAccess: { expiresAt: string } | null;
  credits: number;
}

function ShareForAccessSection() {
  const { toast } = useToast();
  const [step, setStep] = useState<"share" | "email" | "code">("share");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [shared, setShared] = useState(false);

  const { data: accessStatus, isLoading: accessLoading } = useQuery<AccessStatus>({
    queryKey: ["/api/access/status"],
  });

  const requestCodeMutation = useMutation({
    mutationFn: async (emailAddr: string) => {
      const res = await apiRequest("POST", "/api/share/request-code", { email: emailAddr });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Code sent", description: "Check your email for the access code." });
      setStep("code");
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message || "Failed to send code", variant: "destructive" });
    },
  });

  const redeemCodeMutation = useMutation({
    mutationFn: async (codeStr: string) => {
      const res = await apiRequest("POST", "/api/share/redeem-code", { code: codeStr });
      return res.json();
    },
    onSuccess: (data: any) => {
      toast({ title: "Free access activated", description: `You have free access until ${new Date(data.expiresAt).toLocaleDateString()}.` });
      queryClient.invalidateQueries({ queryKey: ["/api/access/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/credits"] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message || "Failed to redeem code", variant: "destructive" });
    },
  });

  const handleShare = async () => {
    const shareUrl = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({
          title: "Eva AI - Quantum Cognitive AI",
          text: "Talk to Eva, a quantum-cognitive AI whose internal state evolves as a living wavefunction.",
          url: shareUrl,
        });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        toast({ title: "Link copied", description: "Share link copied to clipboard." });
      }
      setShared(true);
      setStep("email");
    } catch (e: any) {
      if (e.name !== "AbortError") {
        await navigator.clipboard.writeText(shareUrl);
        toast({ title: "Link copied", description: "Share link copied to clipboard." });
        setShared(true);
        setStep("email");
      }
    }
  };

  if (accessLoading) {
    return (
      <Card className="mb-8" data-testid="share-access-loading">
        <CardContent className="py-6 flex justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (accessStatus?.isAdmin) {
    return (
      <Card className="mb-8" data-testid="admin-access-card">
        <CardContent className="py-6 text-center">
          <Badge className="bg-indigo-500 text-white" data-testid="badge-admin-access">
            Admin - Unlimited Access
          </Badge>
        </CardContent>
      </Card>
    );
  }

  if (accessStatus?.freeAccess) {
    const expiresDate = new Date(accessStatus.freeAccess.expiresAt);
    return (
      <Card className="mb-8" data-testid="free-access-active-card">
        <CardContent className="py-6 text-center space-y-2">
          <Badge className="bg-green-500 text-white" data-testid="badge-free-access">
            Free Access Active
          </Badge>
          <p className="text-sm text-muted-foreground" data-testid="text-free-access-expiry">
            Free access active until {expiresDate.toLocaleDateString()}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mb-8" data-testid="share-access-card">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Gift className="h-5 w-5 text-indigo-500" />
          Share for Free Access
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground" data-testid="text-share-description">
          Share Eva AI with others and get 7 days of free access - no credits needed!
        </p>

        {step === "share" && (
          <Button onClick={handleShare} className="w-full" data-testid="button-share">
            <Share2 className="h-4 w-4 mr-2" />
            Share Eva AI
          </Button>
        )}

        {step === "email" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-green-600">
              <Check className="h-3.5 w-3.5" />
              <span>Shared successfully</span>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Enter your email to receive your code</label>
              <Input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-testid="input-share-email"
              />
            </div>
            <Button
              onClick={() => requestCodeMutation.mutate(email)}
              disabled={!email || requestCodeMutation.isPending}
              className="w-full"
              data-testid="button-send-code"
            >
              {requestCodeMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Mail className="h-4 w-4 mr-2" />
              )}
              Send Me My Code
            </Button>
          </div>
        )}

        {step === "code" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-green-600">
              <Check className="h-3.5 w-3.5" />
              <span>Code sent to {email}</span>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Enter your 6-character code</label>
              <Input
                type="text"
                placeholder="ABC123"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={6}
                data-testid="input-redeem-code"
              />
            </div>
            <Button
              onClick={() => redeemCodeMutation.mutate(code)}
              disabled={code.length < 6 || redeemCodeMutation.isPending}
              className="w-full"
              data-testid="button-redeem-code"
            >
              {redeemCodeMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <KeyRound className="h-4 w-4 mr-2" />
              )}
              Redeem Code
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function CreditStore() {
  const [selectedPackage, setSelectedPackage] = useState<CreditPackage | null>(null);
  const [paypalReady, setPaypalReady] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  const { data: packages, isLoading: packagesLoading } = useQuery<CreditPackage[]>({
    queryKey: ["/api/credits/packages"],
  });

  const { data: paypalStatus } = useQuery<{ enabled: boolean }>({
    queryKey: ["/api/paypal/status"],
  });

  const { data: credits } = useQuery<{ credits: number }>({
    queryKey: ["/api/credits"],
  });

  const initPayPal = async () => {
    try {
      const clientToken: string = await fetch("/paypal/setup")
        .then((res) => res.json())
        .then((data) => data.clientToken);

      const sdkInstance = await (window as any).paypal.createInstance({
        clientToken,
        components: ["paypal-payments"],
      });

      const paypalCheckout = sdkInstance.createPayPalOneTimePaymentSession({
        onApprove: async (data: any) => {
          setProcessing(true);
          try {
            const response = await fetch(`/paypal/order/${data.orderId}/capture`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
            });
            const result = await response.json();
            if (result.status === "COMPLETED") {
              setSuccess(true);
              setSelectedPackage(null);
              queryClient.invalidateQueries({ queryKey: ["/api/credits"] });
            } else {
              setError("Payment was not completed. Please try again.");
            }
          } catch (e) {
            setError("Failed to process payment. Please try again.");
          } finally {
            setProcessing(false);
          }
        },
        onCancel: () => {
          setError("");
        },
        onError: (err: any) => {
          console.error("PayPal error:", err);
          setError("Payment failed. Please try again.");
        },
      });

      const paypalButton = document.getElementById("paypal-checkout-btn");
      if (paypalButton) {
        const handler = async () => {
          try {
            const orderPromise = fetch("/paypal/order", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify({
                amount: selectedPackage!.price,
                currency: "USD",
                intent: "CAPTURE",
              }),
            }).then(r => r.json()).then(d => ({ orderId: d.id }));

            await paypalCheckout.start({ paymentFlow: "auto" }, orderPromise);
          } catch (e) {
            console.error(e);
          }
        };
        paypalButton.addEventListener("click", handler);
        setPaypalReady(true);
        return () => paypalButton.removeEventListener("click", handler);
      }
    } catch (e) {
      console.error("PayPal init error:", e);
      setError("Failed to initialize payment. Please try again.");
    }
  };

  const loadPayPal = async () => {
    try {
      if (!(window as any).paypal) {
        const script = document.createElement("script");
        script.src = import.meta.env.PROD
          ? "https://www.paypal.com/web-sdk/v6/core"
          : "https://www.sandbox.paypal.com/web-sdk/v6/core";
        script.async = true;
        script.onload = () => initPayPal();
        document.body.appendChild(script);
      } else {
        await initPayPal();
      }
    } catch (e) {
      console.error("Failed to load PayPal SDK", e);
      setError("Failed to load payment system. Please try again.");
    }
  };

  const handleSelectPackage = (pkg: CreditPackage) => {
    setSelectedPackage(pkg);
    setError("");
    setPaypalReady(false);
    if (paypalStatus?.enabled) {
      setTimeout(() => loadPayPal(), 100);
    }
  };

  const perCreditCost = (pkg: CreditPackage) => {
    return (parseFloat(pkg.price) / pkg.credits * 100).toFixed(1);
  };

  const bestValue = packages ? packages.reduce((best, pkg) => {
    const cost = parseFloat(pkg.price) / pkg.credits;
    const bestCost = parseFloat(best.price) / best.credits;
    return cost < bestCost ? pkg : best;
  }, packages[0]) : null;

  if (success) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background p-4" data-testid="purchase-success">
        <Card className="max-w-sm w-full text-center">
          <CardContent className="pt-8 pb-6 space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-green-500/10 flex items-center justify-center">
              <Check className="h-8 w-8 text-green-500" />
            </div>
            <h2 className="text-xl font-semibold" data-testid="text-success-title">Credits added</h2>
            <p className="text-muted-foreground text-sm">Your credits have been added to your account. You can continue your conversation with Eva.</p>
            <Link href="/">
              <Button className="w-full" data-testid="button-back-to-chat">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to Eva
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background" data-testid="credit-store-page">
      <div className="max-w-2xl mx-auto p-6 md:p-10">
        <div className="mb-8">
          <Link href="/">
            <Button variant="ghost" size="sm" data-testid="button-back">
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              Back
            </Button>
          </Link>
        </div>

        <div className="text-center mb-10">
          <h1 className="text-3xl font-bold mb-2" data-testid="text-store-title">Get more credits</h1>
          <p className="text-muted-foreground" data-testid="text-store-subtitle">
            Each message with Eva costs 1 credit. Pick a package below.
          </p>
          {credits && (
            <div className="mt-3 inline-flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-amber-500" />
              <span className="text-sm text-muted-foreground">Current balance: <span className="font-semibold text-foreground" data-testid="text-current-credits">{credits.credits}</span> credits</span>
            </div>
          )}
        </div>

        <ShareForAccessSection />

        {packagesLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3 mb-8">
            {packages?.map((pkg) => (
              <Card
                key={pkg.id}
                className={`relative cursor-pointer transition-all ${selectedPackage?.id === pkg.id ? "ring-2 ring-indigo-500 border-indigo-500" : "hover-elevate"}`}
                onClick={() => handleSelectPackage(pkg)}
                data-testid={`card-package-${pkg.id}`}
              >
                {bestValue?.id === pkg.id && (
                  <Badge className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-indigo-500 text-white" data-testid="badge-best-value">
                    Best value
                  </Badge>
                )}
                <CardHeader className="pb-2 text-center">
                  <div className="flex items-center justify-center gap-1 mb-1">
                    <Zap className="h-5 w-5 text-amber-500" />
                    <CardTitle className="text-2xl" data-testid={`text-credits-${pkg.id}`}>{pkg.credits}</CardTitle>
                  </div>
                  <p className="text-xs text-muted-foreground">credits</p>
                </CardHeader>
                <CardContent className="text-center pb-5">
                  <p className="text-2xl font-bold mb-1" data-testid={`text-price-${pkg.id}`}>${pkg.price}</p>
                  <p className="text-xs text-muted-foreground">{perCreditCost(pkg)}c per credit</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {selectedPackage && paypalStatus?.enabled && (
          <div className="text-center space-y-4" data-testid="paypal-checkout-section">
            <p className="text-sm text-muted-foreground">
              {selectedPackage.credits} credits for ${selectedPackage.price}
            </p>
            <Button
              id="paypal-checkout-btn"
              disabled={!paypalReady || processing}
              className="w-full max-w-xs mx-auto"
              data-testid="button-paypal-checkout"
            >
              {processing ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              {processing ? "Processing..." : paypalReady ? "Pay with PayPal" : "Loading PayPal..."}
            </Button>
          </div>
        )}

        {selectedPackage && !paypalStatus?.enabled && (
          <div className="text-center" data-testid="paypal-unavailable">
            <Card className="max-w-sm mx-auto">
              <CardContent className="pt-6 pb-4 text-center space-y-2">
                <p className="text-sm text-muted-foreground">Payment processing is being set up. Check back soon.</p>
              </CardContent>
            </Card>
          </div>
        )}

        {error && (
          <p className="text-center text-sm text-destructive mt-4" data-testid="text-payment-error">{error}</p>
        )}

        <div className="mt-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Secure payment via PayPal</span>
        </div>
      </div>
    </div>
  );
}
