import { useState } from "react";
import { Copy, Check, Building2 } from "lucide-react";

type CopyBlockProps = {
  label: string;
  hint?: string;
  text: string;
  testid: string;
};

function CopyBlock({ label, hint, text, testid }: CopyBlockProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4 mb-4" data-testid={`block-${testid}`}>
      <div className="flex items-center justify-between gap-3 mb-2">
        <div>
          <p className="text-sm font-semibold text-foreground" data-testid={`label-${testid}`}>{label}</p>
          {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
        </div>
        <button
          type="button"
          onClick={copy}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition-colors"
          data-testid={`button-copy-${testid}`}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="text-sm leading-relaxed text-foreground whitespace-pre-line" data-testid={`text-${testid}`}>
        {text}
      </p>
    </div>
  );
}

const KEYWORDS = "Artificial intelligence software";

const KEYWORD_ALTERNATES = [
  "AI software development",
  "Educational AI platform",
  "Software technology company",
];

const DESCRIPTION_SHORT =
  "Independent software business that builds easy to use AI tools, including a web app where people chat with an AI assistant, watch how AI works in real time, and create their own languages and writing systems.";

const DESCRIPTION_MEDIUM =
  "I run a small, independent software business that builds friendly AI tools people can actually use. My main product is a web app where anyone can chat with an AI assistant, see how AI thinks and changes in real time, and even invent their own languages and writing systems. It runs right in a browser on a phone or computer, so there is nothing to install. Customers can buy credits to unlock the premium AI features.";

const REVENUE_NOTE =
  "Early AI app: about $2 revenue so far, but daily traffic, returning users, and fast growth.";

const REVENUE_NOTE_ALT =
  "New AI app, tiny revenue so far, but growing fast with daily traffic and returning users.";

const DESCRIPTION_LONG =
  "I run a small, independent software business that builds friendly AI tools people can actually use and enjoy.\n\n" +
  "My main product is a web app where anyone can chat with an AI assistant, watch how AI thinks and changes in real time, and even create their own languages and writing systems. It works right in a browser on a phone or a computer, so there is nothing to install.\n\n" +
  "I started this because I believe advanced AI should feel approachable and creative instead of cold or confusing. Every part of it is simple enough for a curious beginner and deep enough for a researcher. Customers can buy credits to unlock the premium features, and I am growing the business steadily on my own.\n\n" +
  "A business card would help me cover everyday operating costs like cloud computing, software services, and the tools I need to keep building and supporting my customers.";

export default function BusinessCard() {
  return (
    <div className="min-h-screen bg-background py-10 px-4" data-testid="page-business-card">
      <div className="mx-auto w-full max-w-2xl">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center">
            <Building2 className="h-5 w-5 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-foreground" data-testid="text-page-title">
            Business card application helper
          </h1>
        </div>
        <p className="text-sm text-muted-foreground mb-6" data-testid="text-page-intro">
          Tap Copy on any box, then paste it into the Wells Fargo form. Everything here is true to what
          your business actually does, just written to read well. Pick the length that fits the field.
        </p>

        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3" data-testid="heading-keywords">
          Business description field (keywords)
        </h2>
        <CopyBlock
          label="Recommended keywords"
          hint="At least two keywords, no commas. This fits the form exactly."
          text={KEYWORDS}
          testid="keywords"
        />
        <div className="rounded-xl border border-border bg-card p-4 mb-8" data-testid="block-keyword-alternates">
          <p className="text-sm font-semibold text-foreground mb-2">Other keyword options</p>
          <ul className="space-y-1.5">
            {KEYWORD_ALTERNATES.map((alt, i) => (
              <li key={i} className="text-sm text-foreground" data-testid={`text-alternate-${i}`}>
                {alt}
              </li>
            ))}
          </ul>
        </div>

        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3" data-testid="heading-revenue">
          Revenue note (under 100 characters)
        </h2>
        <CopyBlock
          label="Honest revenue line"
          hint={`${REVENUE_NOTE.length} characters. Upfront about low revenue, leads with your growth.`}
          text={REVENUE_NOTE}
          testid="revenue-note"
        />
        <CopyBlock
          label="Shorter option"
          hint={`${REVENUE_NOTE_ALT.length} characters.`}
          text={REVENUE_NOTE_ALT}
          testid="revenue-note-alt"
        />

        <div className="mb-8" />

        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3" data-testid="heading-descriptions">
          Longer description (if there is more room)
        </h2>
        <CopyBlock
          label="Short version"
          hint="One sentence. Good for a tiny box."
          text={DESCRIPTION_SHORT}
          testid="desc-short"
        />
        <CopyBlock
          label="Medium version"
          hint="A few sentences. Good for a normal text field."
          text={DESCRIPTION_MEDIUM}
          testid="desc-medium"
        />
        <CopyBlock
          label="Full version"
          hint="A short, warm paragraph. Good if they give you a big box."
          text={DESCRIPTION_LONG}
          testid="desc-long"
        />

        <p className="text-xs text-muted-foreground mt-6" data-testid="text-footer-note">
          Tip: keep it honest. Do not add income numbers, customer counts, or dates you are not sure of.
          A clear, genuine description reads better than big claims.
        </p>
      </div>
    </div>
  );
}
