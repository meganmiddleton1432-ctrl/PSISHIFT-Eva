import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Zap, ArrowLeft, Check, Loader2, ShieldCheck, Share2, Gift, Mail, KeyRound, Heart, Tag, Crown, Repeat, Copy, X } from "lucide-react";
import { Link } from "wouter";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { InstallAppButton } from "@/components/InstallAppButton";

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
  unlimited?: boolean;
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

interface DiscountInfo {
  code: string;
  discountPercent: number;
  type: string;
  expiresAt?: string;
}

interface DiscountsResponse {
  discounts: DiscountInfo[];
  purchaseCount: number;
  isNewUser: boolean;
  isLoyalUser: boolean;
}

interface SubscriptionInfo {
  id: number;
  plan: string;
  status: string;
  creditsPerMonth: number;
  pricePerMonth: string;
  expiresAt: string;
}

export default function CreditStore() {
  const { toast } = useToast();
  const [selectedPackage, setSelectedPackage] = useState<CreditPackage | null>(null);
  const [paypalReady, setPaypalReady] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [thankYouCode, setThankYouCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [appliedDiscount, setAppliedDiscount] = useState<{ code: string; discountPercent: number } | null>(null);
  const [discountInput, setDiscountInput] = useState("");
  const [showCodeInput, setShowCodeInput] = useState(false);
  const [cancelSafetyCodes, setCancelSafetyCodes] = useState<string[]>([]);

  const { data: packages, isLoading: packagesLoading } = useQuery<CreditPackage[]>({
    queryKey: ["/api/credits/packages"],
  });

  const { data: paypalStatus } = useQuery<{ enabled: boolean; paused?: boolean }>({
    queryKey: ["/api/paypal/status"],
  });

  const { data: credits } = useQuery<{ credits: number; unlimited?: boolean }>({
    queryKey: ["/api/credits"],
  });

  const { data: discountsData } = useQuery<DiscountsResponse>({
    queryKey: ["/api/discounts/available"],
  });

  const { data: subscriptionData } = useQuery<{ subscription: SubscriptionInfo | null }>({
    queryKey: ["/api/subscription/status"],
  });

  const validateDiscountMutation = useMutation({
    mutationFn: async (code: string) => {
      const res = await apiRequest("POST", "/api/discounts/validate", { code });
      return res.json();
    },
    onSuccess: (data: any) => {
      setAppliedDiscount({ code: data.code, discountPercent: data.discountPercent });
      setShowCodeInput(false);
      setDiscountInput("");
      toast({ title: "Code applied", description: `${data.discountPercent}% discount applied to your purchase.` });
    },
    onError: (error: any) => {
      toast({ title: "Invalid code", description: error.message || "Could not apply this code.", variant: "destructive" });
    },
  });

  const [subscriptionProcessing, setSubscriptionProcessing] = useState(false);
  const [paypalSdkReady, setPaypalSdkReady] = useState(false);

  const cancelSubscriptionMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/subscription/cancel");
      return res.json();
    },
    onSuccess: (data: any) => {
      if (data.safetyCodes && data.safetyCodes.length > 0) {
        setCancelSafetyCodes(data.safetyCodes);
      }
      toast({ title: "Subscription cancelled", description: "Your subscription has been cancelled." });
      queryClient.invalidateQueries({ queryKey: ["/api/subscription/status"] });
      queryClient.invalidateQueries({ queryKey: ["/api/discounts/available"] });
    },
    onError: (error: any) => {
      toast({ title: "Error", description: error.message || "Failed to cancel.", variant: "destructive" });
    },
  });

  const { data: paypalClientId } = useQuery<{ clientId: string }>({
    queryKey: ["/api/paypal/client-id"],
    enabled: !!paypalStatus?.enabled,
  });

  const creditButtonContainerRef = useRef<HTMLDivElement>(null);
  const subscriptionButtonContainerRef = useRef<HTMLDivElement>(null);
  const currentPackageRef = useRef<CreditPackage | null>(null);

  const loadPayPalSdk = useCallback((clientId: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      if ((window as any).paypal) {
        setPaypalSdkReady(true);
        resolve();
        return;
      }
      const existing = document.getElementById("paypal-sdk-script");
      if (existing) {
        if ((window as any).paypal) {
          setPaypalSdkReady(true);
          resolve();
        } else {
          existing.addEventListener("load", () => {
            setPaypalSdkReady(true);
            resolve();
          });
        }
        return;
      }
      const script = document.createElement("script");
      script.id = "paypal-sdk-script";
      script.src = import.meta.env.PROD
        ? `https://www.paypal.com/sdk/js?client-id=${clientId}&currency=USD&intent=capture&components=buttons`
        : `https://www.sandbox.paypal.com/sdk/js?client-id=${clientId}&currency=USD&intent=capture&components=buttons`;
      script.async = true;
      script.onload = () => {
        setPaypalSdkReady(true);
        resolve();
      };
      script.onerror = () => reject(new Error("Failed to load PayPal SDK"));
      document.body.appendChild(script);
    });
  }, []);

  const renderCreditButtons = useCallback(async () => {
    if (!creditButtonContainerRef.current || !(window as any).paypal || !currentPackageRef.current) return;
    creditButtonContainerRef.current.innerHTML = "";
    const pkg = currentPackageRef.current;
    const finalPrice = appliedDiscount
      ? (parseFloat(pkg.price) * (1 - appliedDiscount.discountPercent / 100)).toFixed(2)
      : pkg.price;

    (window as any).paypal.Buttons({
      createOrder: async () => {
        try {
          const res = await fetch("/paypal/order", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ amount: finalPrice, currency: "USD", intent: "CAPTURE" }),
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            console.error("PayPal create order failed:", res.status, errData);
            throw new Error(errData.error || `Server error ${res.status}`);
          }
          const data = await res.json();
          if (!data.id) throw new Error("No order ID returned");
          return data.id;
        } catch (e: any) {
          console.error("PayPal createOrder error:", e);
          setError(e.message || "Failed to create order. Please try again.");
          throw e;
        }
      },
      onApprove: async (data: any) => {
        setProcessing(true);
        try {
          const res = await fetch(`/paypal/order/${data.orderID}/capture`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
          });
          const result = await res.json();
          if (result.status === "COMPLETED") {
            if (result.thankYouCode) setThankYouCode(result.thankYouCode);
            setSuccess(true);
            setSelectedPackage(null);
            queryClient.invalidateQueries({ queryKey: ["/api/credits"] });
            queryClient.invalidateQueries({ queryKey: ["/api/discounts/available"] });
            queryClient.invalidateQueries({ queryKey: ["/api/purchases/history"] });
          } else {
            console.error("PayPal capture result:", result);
            setError("Payment was not completed. Please try again.");
          }
        } catch (e: any) {
          console.error("PayPal capture error:", e);
          setError("Failed to process payment. Please try again.");
        } finally {
          setProcessing(false);
        }
      },
      onError: (err: any) => {
        console.error("PayPal onError:", err);
        const msg = err?.message || String(err);
        if (msg.includes("INSTRUMENT_DECLINED")) {
          setError("Your payment method was declined. Please try a different card or PayPal account.");
        } else if (msg.includes("PAYER_ACTION_REQUIRED")) {
          setError("Additional action is required in your PayPal account to complete payment.");
        } else {
          setError("Payment failed. Please try again.");
        }
      },
    }).render(creditButtonContainerRef.current);
    setPaypalReady(true);
  }, [appliedDiscount]);

  const renderSubscriptionButtons = useCallback(async () => {
    if (!subscriptionButtonContainerRef.current || !(window as any).paypal) return;
    subscriptionButtonContainerRef.current.innerHTML = "";

    (window as any).paypal.Buttons({
      createOrder: async () => {
        const res = await fetch("/api/subscription/create-order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
        });
        if (!res.ok) throw new Error("Failed to create subscription order");
        const data = await res.json();
        if (!data.id) throw new Error("No order ID returned");
        return data.id;
      },
      onApprove: async (data: any) => {
        setSubscriptionProcessing(true);
        try {
          const res = await fetch(`/api/subscription/capture/${data.orderID}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
          });
          const result = await res.json();
          if (result.status === "COMPLETED") {
            toast({ title: "Subscribed", description: "500 credits have been added to your account." });
            queryClient.invalidateQueries({ queryKey: ["/api/subscription/status"] });
            queryClient.invalidateQueries({ queryKey: ["/api/credits"] });
          } else {
            toast({ title: "Error", description: "Payment was not completed.", variant: "destructive" });
          }
        } catch {
          toast({ title: "Error", description: "Failed to process subscription payment.", variant: "destructive" });
        } finally {
          setSubscriptionProcessing(false);
        }
      },
      onError: (err: any) => {
        console.error("PayPal subscription error:", err);
        toast({ title: "Error", description: "Subscription payment failed.", variant: "destructive" });
      },
    }).render(subscriptionButtonContainerRef.current);
  }, [toast]);

  useEffect(() => {
    if (!paypalClientId?.clientId || !paypalStatus?.enabled) return;
    loadPayPalSdk(paypalClientId.clientId).catch((e) => {
      console.error("Failed to load PayPal SDK:", e);
      setError("Failed to load payment system. Please try again.");
    });
  }, [paypalClientId, paypalStatus, loadPayPalSdk]);

  useEffect(() => {
    if (!selectedPackage || !paypalSdkReady) return;
    currentPackageRef.current = selectedPackage;
    renderCreditButtons();
  }, [selectedPackage, appliedDiscount, renderCreditButtons, paypalSdkReady]);

  useEffect(() => {
    if (!paypalSdkReady || subscriptionData?.subscription) return;
    const timer = setTimeout(() => renderSubscriptionButtons(), 200);
    return () => clearTimeout(timer);
  }, [paypalSdkReady, subscriptionData, renderSubscriptionButtons]);

  const handleSelectPackage = (pkg: CreditPackage) => {
    setSelectedPackage(pkg);
    setError("");
    setPaypalReady(false);
  };

  const perCreditCost = (pkg: CreditPackage) => {
    return (parseFloat(pkg.price) / pkg.credits * 100).toFixed(1);
  };

  const getDiscountedPrice = (price: string) => {
    if (!appliedDiscount) return null;
    const original = parseFloat(price);
    const discounted = original * (1 - appliedDiscount.discountPercent / 100);
    return discounted.toFixed(2);
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copied", description: "Code copied to clipboard." });
  };

  const applyDiscountCode = (code: string) => {
    validateDiscountMutation.mutate(code);
  };

  const bestValue = packages ? packages.reduce((best, pkg) => {
    const cost = parseFloat(pkg.price) / pkg.credits;
    const bestCost = parseFloat(best.price) / best.credits;
    return cost < bestCost ? pkg : best;
  }, packages[0]) : null;

  if (success) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-background p-4" data-testid="purchase-success">
        <Card className="max-w-md w-full text-center">
          <CardContent className="pt-8 pb-6 space-y-5">
            <div className="w-16 h-16 mx-auto rounded-full bg-green-500/10 flex items-center justify-center">
              <Heart className="h-8 w-8 text-green-500" />
            </div>
            <h2 className="text-xl font-semibold" data-testid="text-success-title">Thank you for funding Eva!</h2>
            <p className="text-muted-foreground text-sm">Your contribution is what keeps her running. Credits have been added to your account.</p>
            {thankYouCode && (
              <Card className="bg-muted/50">
                <CardContent className="pt-4 pb-4 space-y-2">
                  <p className="text-sm font-medium">Here is 20% off your next purchase</p>
                  <div className="flex items-center justify-center gap-2">
                    <code className="text-lg font-mono font-bold tracking-wider" data-testid="text-thank-you-code">{thankYouCode}</code>
                    <Button size="icon" variant="ghost" onClick={() => copyToClipboard(thankYouCode)} data-testid="button-copy-thank-you-code">
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Use this code on your next purchase for 20% off</p>
                </CardContent>
              </Card>
            )}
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

  if (paypalStatus?.paused) {
    return (
      <div className="min-h-screen bg-background" data-testid="credit-store-paused">
        <div className="max-w-2xl mx-auto p-6 md:p-10">
          <div className="mb-8 flex items-center justify-between gap-2">
            <Link href="/">
              <Button variant="ghost" size="sm" data-testid="button-back">
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Back
              </Button>
            </Link>
            <InstallAppButton variant="outline" size="sm" />
          </div>

          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold mb-2" data-testid="text-store-title">Eva is free for everyone right now</h1>
            <p className="text-muted-foreground" data-testid="text-store-subtitle">
              Paying for credits and the monthly plan is paused for a little while, so every message is on the house.
            </p>
            <div className="mt-3 inline-flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-amber-500" />
              <span className="text-sm text-muted-foreground">Your balance: <span className="font-semibold text-foreground" data-testid="text-current-credits">Unlimited</span></span>
            </div>
          </div>

          <Card className="mb-6" data-testid="paused-notice-card">
            <CardContent className="pt-6 pb-6 space-y-3">
              <p className="text-sm text-muted-foreground">
                Buying credits and the monthly plan are turned off right now while a new payment account is being set up. You do not need to pay for anything. Everyone has unlimited credits in the meantime.
              </p>
              <p className="text-sm text-muted-foreground">
                If you would like to help keep Eva running, you can chip in through the support page instead. Every little bit helps cover her server costs and keeps Eva green and online.
              </p>
            </CardContent>
          </Card>

          <a href="https://gofund.me/e861bace4" target="_blank" rel="noopener noreferrer" data-testid="link-gofundme-support">
            <Button className="w-full" size="lg" data-testid="button-support-gofundme">
              <Heart className="h-4 w-4 mr-2" />
              Support Eva on GoFundMe
            </Button>
          </a>

          <div className="mt-8">
            <Link href="/">
              <Button variant="outline" className="w-full" data-testid="button-back-to-chat">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to Eva
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const newUserCode = discountsData?.discounts.find(d => d.type === 'new_user');
  const loyalUserCode = discountsData?.discounts.find(d => d.type === 'loyal_user');
  const otherCodes = discountsData?.discounts.filter(d => d.type === 'post_purchase') || [];

  return (
    <div className="min-h-screen bg-background" data-testid="credit-store-page">
      <div className="max-w-2xl mx-auto p-6 md:p-10">
        <div className="mb-8 flex items-center justify-between gap-2">
          <Link href="/">
            <Button variant="ghost" size="sm" data-testid="button-back">
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              Back
            </Button>
          </Link>
          <InstallAppButton variant="outline" size="sm" />
        </div>

        <div className="text-center mb-10">
          <h1 className="text-3xl font-bold mb-2" data-testid="text-store-title">Get more credits</h1>
          <p className="text-muted-foreground" data-testid="text-store-subtitle">
            Each message with Eva costs 1 credit. Pick a package below.
          </p>
          {credits && (
            <div className="mt-3 inline-flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-amber-500" />
              <span className="text-sm text-muted-foreground">Current balance: <span className="font-semibold text-foreground" data-testid="text-current-credits">{credits.unlimited ? "Unlimited" : credits.credits}</span>{!credits.unlimited && " credits"}</span>
            </div>
          )}
        </div>

        <ShareForAccessSection />

        <Card className="mb-8" data-testid="appreciation-card">
          <CardContent className="pt-5 pb-5">
            <div className="flex items-start gap-3">
              <Heart className="h-5 w-5 text-rose-400 mt-0.5 shrink-0" />
              <p className="text-sm text-muted-foreground">
                Your support means the world. I'm an independent researcher building Eva as a passion project, and every credit purchase directly helps keep her running and this research moving forward. Thank you for being part of this journey.
              </p>
            </div>
          </CardContent>
        </Card>

        {discountsData && (newUserCode || loyalUserCode || otherCodes.length > 0) && (
          <div className="space-y-3 mb-8" data-testid="discounts-section">
            {newUserCode && !appliedDiscount && (
              <Card className="border-indigo-500/30" data-testid="new-user-discount-card">
                <CardContent className="pt-4 pb-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <Gift className="h-4 w-4 text-indigo-500" />
                      <span className="text-sm">Welcome! Use code <code className="font-mono font-bold" data-testid="text-welcome-code">{newUserCode.code}</code> for 25% off your first purchase</span>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => applyDiscountCode(newUserCode.code)} data-testid="button-apply-welcome">
                      Apply
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {loyalUserCode && !appliedDiscount && (
              <Card className="border-amber-500/30" data-testid="loyal-user-discount-card">
                <CardContent className="pt-4 pb-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <Crown className="h-4 w-4 text-amber-500" />
                      <span className="text-sm">You're amazing! Here's a free pack on us - use code <code className="font-mono font-bold" data-testid="text-loyal-code">{loyalUserCode.code}</code></span>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => applyDiscountCode(loyalUserCode.code)} data-testid="button-apply-loyal">
                      Apply
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            {otherCodes.length > 0 && !appliedDiscount && (
              <Card data-testid="other-discounts-card">
                <CardContent className="pt-4 pb-4 space-y-2">
                  <p className="text-sm font-medium flex items-center gap-2">
                    <Tag className="h-4 w-4" />
                    Your available codes
                  </p>
                  {otherCodes.map((d) => (
                    <div key={d.code} className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <code className="font-mono text-sm font-bold" data-testid={`text-discount-code-${d.code}`}>{d.code}</code>
                        <Badge variant="secondary" data-testid={`badge-discount-${d.code}`}>{d.discountPercent}% off</Badge>
                        <span className="text-xs text-muted-foreground">{d.type === 'post_purchase' ? 'Thank you discount' : 'Safety net'}</span>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => applyDiscountCode(d.code)} data-testid={`button-apply-${d.code}`}>
                        Apply
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {appliedDiscount && (
          <Card className="mb-6 border-green-500/30" data-testid="applied-discount-card">
            <CardContent className="pt-4 pb-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-green-500" />
                  <span className="text-sm">Code <code className="font-mono font-bold">{appliedDiscount.code}</code> applied - {appliedDiscount.discountPercent}% off</span>
                </div>
                <Button size="icon" variant="ghost" onClick={() => setAppliedDiscount(null)} data-testid="button-remove-discount">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!appliedDiscount && (
          <div className="mb-8">
            {!showCodeInput ? (
              <Button variant="ghost" size="sm" onClick={() => setShowCodeInput(true)} data-testid="button-have-code">
                <Tag className="h-4 w-4 mr-1.5" />
                Have a code?
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Enter discount code"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value.toUpperCase())}
                  data-testid="input-discount-code"
                />
                <Button
                  onClick={() => validateDiscountMutation.mutate(discountInput)}
                  disabled={!discountInput || validateDiscountMutation.isPending}
                  data-testid="button-apply-code"
                >
                  {validateDiscountMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
                </Button>
                <Button variant="ghost" size="icon" onClick={() => { setShowCodeInput(false); setDiscountInput(""); }} data-testid="button-cancel-code">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        )}

        {packagesLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3 mb-8">
            {packages?.map((pkg) => {
              const discountedPrice = getDiscountedPrice(pkg.price);
              return (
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
                  {appliedDiscount && (
                    <Badge className="absolute -top-2.5 right-2 bg-green-600 text-white" data-testid={`badge-discount-applied-${pkg.id}`}>
                      {appliedDiscount.discountPercent}% off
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
                    {discountedPrice ? (
                      <div>
                        <p className="text-sm text-muted-foreground line-through" data-testid={`text-original-price-${pkg.id}`}>${pkg.price}</p>
                        <p className="text-2xl font-bold mb-1 text-green-600 dark:text-green-400" data-testid={`text-price-${pkg.id}`}>${discountedPrice}</p>
                      </div>
                    ) : (
                      <p className="text-2xl font-bold mb-1" data-testid={`text-price-${pkg.id}`}>${pkg.price}</p>
                    )}
                    <p className="text-xs text-muted-foreground">{perCreditCost(pkg)}c per credit</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {selectedPackage && paypalStatus?.enabled && (
          <div className="space-y-4" data-testid="paypal-checkout-section">
            <p className="text-sm text-muted-foreground text-center">
              {selectedPackage.credits} credits for ${appliedDiscount ? getDiscountedPrice(selectedPackage.price) : selectedPackage.price}
            </p>
            {appliedDiscount && appliedDiscount.discountPercent >= 100 ? (
              <div className="max-w-xs mx-auto" data-testid="free-claim-section">
                {processing ? (
                  <div className="flex items-center justify-center gap-2 py-4">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span className="text-sm">Claiming your free credits...</span>
                  </div>
                ) : (
                  <Button
                    className="w-full"
                    data-testid="button-claim-free-credits"
                    onClick={async () => {
                      setProcessing(true);
                      setError("");
                      try {
                        const res = await apiRequest("POST", "/api/credits/redeem-free", {
                          packageId: selectedPackage.id,
                          discountCode: appliedDiscount.code,
                        });
                        const result = await res.json();
                        if (result.status === "COMPLETED") {
                          setSuccess(true);
                          setSelectedPackage(null);
                          setAppliedDiscount(null);
                          queryClient.invalidateQueries({ queryKey: ["/api/credits"] });
                          queryClient.invalidateQueries({ queryKey: ["/api/discounts/available"] });
                          queryClient.invalidateQueries({ queryKey: ["/api/purchases/history"] });
                          toast({ title: "Credits claimed", description: `${result.credits} free credits added to your account.` });
                        } else {
                          setError(result.error || "Failed to claim credits.");
                        }
                      } catch (e: any) {
                        setError(e.message || "Failed to claim free credits.");
                      } finally {
                        setProcessing(false);
                      }
                    }}
                  >
                    <Gift className="h-4 w-4 mr-2" />
                    Claim {selectedPackage.credits} Free Credits
                  </Button>
                )}
              </div>
            ) : processing ? (
              <div className="flex items-center justify-center gap-2 py-4">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="text-sm">Processing payment...</span>
              </div>
            ) : (
              <div className="max-w-xs mx-auto" data-testid="paypal-credit-buttons">
                <div ref={creditButtonContainerRef} />
                {!paypalReady && (
                  <div className="flex items-center justify-center gap-2 py-4">
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    <span className="text-sm text-muted-foreground">Loading PayPal...</span>
                  </div>
                )}
              </div>
            )}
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

        <Card className="mt-10 mb-8" data-testid="subscription-card">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Repeat className="h-5 w-5 text-indigo-500" />
              Eva Monthly
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-baseline justify-between gap-2 flex-wrap">
              <div>
                <p className="text-2xl font-bold" data-testid="text-subscription-price">$2.49<span className="text-sm font-normal text-muted-foreground">/month</span></p>
                <p className="text-sm text-muted-foreground">500 credits every month</p>
              </div>
              {subscriptionData?.subscription ? (
                <Badge variant="secondary" data-testid="badge-subscription-active">Active</Badge>
              ) : null}
            </div>

            {cancelSafetyCodes.length > 0 && (
              <Card className="bg-muted/50" data-testid="safety-codes-card">
                <CardContent className="pt-4 pb-4 space-y-2">
                  <p className="text-sm font-medium">Your safety net codes (100% off each):</p>
                  {cancelSafetyCodes.map((code) => (
                    <div key={code} className="flex items-center gap-2">
                      <code className="font-mono font-bold" data-testid={`text-safety-code-${code}`}>{code}</code>
                      <Button size="icon" variant="ghost" onClick={() => copyToClipboard(code)} data-testid={`button-copy-safety-${code}`}>
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {subscriptionData?.subscription ? (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  Renews {new Date(subscriptionData.subscription.expiresAt).toLocaleDateString()}
                </p>
                <Button
                  variant="outline"
                  onClick={() => cancelSubscriptionMutation.mutate()}
                  disabled={cancelSubscriptionMutation.isPending}
                  data-testid="button-cancel-subscription"
                >
                  {cancelSubscriptionMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Cancel Subscription
                </Button>
              </div>
            ) : paypalStatus?.enabled ? (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  If you ever need to cancel, you'll receive 2 free credit packs as a safety net.
                </p>
                {subscriptionProcessing ? (
                  <div className="flex items-center gap-2 py-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="text-sm">Processing subscription...</span>
                  </div>
                ) : (
                  <div className="max-w-xs" data-testid="paypal-subscription-buttons">
                    <div ref={subscriptionButtonContainerRef} />
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-muted-foreground">
                  Payment system is loading. Please wait...
                </p>
                <div className="flex items-center gap-2 py-2">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Loading payment system...</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="mt-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Secure payment via PayPal</span>
        </div>
      </div>
    </div>
  );
}
