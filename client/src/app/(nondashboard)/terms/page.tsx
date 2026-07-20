import { FileText, UserCheck, Building2, CreditCard, RotateCcw, FileSignature, ShieldAlert, Bell } from "lucide-react";
import Link from "next/link";

const sections = [
  {
    number: "01",
    title: "Acceptance of Terms",
    content: "By accessing or using Havyn, you agree to be bound by these Terms of Service. If you do not agree, do not use our platform.",
  },
  {
    number: "02",
    title: "Platform Overview",
    content: "Havyn is a rental property marketplace connecting tenants, agents, and landlords in Nigeria. We facilitate property discovery, applications, lease management, and payments. Havyn is not a party to any lease agreement between tenants and property owners.",
  },
  {
    number: "03",
    title: "User Accounts",
    items: [
      "You must provide accurate information when creating an account",
      "You are responsible for maintaining the security of your account credentials",
      "One person may not hold multiple accounts of the same role",
      "We reserve the right to suspend or terminate accounts that violate these terms",
    ],
  },
  {
    number: "04",
    title: "Identity Verification",
    content: "Agents and landlords must complete identity verification (NIN + selfie) via Smile Identity before listing properties. Tenants must complete their profile before submitting applications. Fraudulent identity information will result in immediate account termination.",
  },
  {
    number: "05",
    title: "Property Listings",
    items: [
      "Agents and landlords are responsible for the accuracy of their listings",
      "All listings are subject to review before going live",
      "Fraudulent or misleading listings will be removed and may result in account suspension",
      "Havyn reserves the right to remove any listing at its discretion",
    ],
  },
  {
    number: "06",
    title: "Payments",
    content: "All payments are processed through Paystack. By making a payment, you agree to Paystack's terms of service. Application fees, rent payments, and subscription fees are subject to our refund policy.",
  },
  {
    number: "07",
    title: "Refunds",
    content: "Refund eligibility depends on the type of payment and the property's cancellation policy. Refund requests are reviewed within 2-3 business days. Approved refunds are processed back to the original payment method.",
  },
  {
    number: "08",
    title: "Subscriptions",
    content: "Agent subscription plans (Basic, Professional, Premium) are billed monthly. You may cancel at any time — your benefits continue until the end of the current billing period. Downgrading takes effect at the next billing cycle.",
  },
  {
    number: "09",
    title: "Lease Agreements",
    content: "Lease documents generated through Havyn are agreements between the tenant and the property owner/agent. Havyn facilitates the creation and digital acceptance of leases but is not a party to these agreements.",
  },
  {
    number: "10",
    title: "Prohibited Conduct",
    items: [
      "Posting false or misleading property information",
      "Using fake identity documents for verification",
      "Harassing other users",
      "Attempting to circumvent the platform for direct transactions",
      "Using automated tools to scrape listings or data",
    ],
  },
  {
    number: "11",
    title: "Limitation of Liability",
    content: "Havyn provides the platform \"as is.\" We are not liable for disputes between tenants and property owners, property conditions, or losses arising from the use of our platform beyond the fees paid to Havyn.",
  },
  {
    number: "12",
    title: "Changes to Terms",
    content: "We may update these terms at any time. Continued use of the platform after changes constitutes acceptance. We will notify users of material changes via email.",
  },
];

const highlights = [
  { icon: UserCheck, label: "Verified Users", description: "All agents & landlords ID-verified" },
  { icon: CreditCard, label: "Secure Payments", description: "PCI DSS compliant via Paystack" },
  { icon: FileSignature, label: "Digital Leases", description: "Legally binding e-acceptance" },
  { icon: ShieldAlert, label: "Zero Tolerance", description: "Fraudulent activity = ban" },
];

const TermsPage = () => {
  return (
    <div className="min-h-screen">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 via-white to-white dark:from-blue-950/20 dark:via-background dark:to-background">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-40 -left-40 w-80 h-80 bg-blue-100/50 dark:bg-blue-900/20 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-4xl mx-auto px-6 sm:px-8 pt-20 pb-12">
          <div className="inline-flex items-center gap-2 bg-primary/10 rounded-full px-4 py-1.5 mb-5">
            <FileText className="w-4 h-4 text-primary" />
            <span className="text-xs font-semibold text-primary uppercase tracking-wider">Terms of Service</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-foreground leading-tight">
            Clear rules, fair platform
          </h1>
          <p className="mt-4 text-muted-foreground text-lg max-w-2xl">
            These terms govern your use of Havyn. We&apos;ve kept them straightforward so you know exactly what to expect.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">Last updated: March 2026</p>
        </div>
      </section>

      {/* Key Highlights */}
      <section className="border-y border-border/50 bg-muted/30 dark:bg-muted/10">
        <div className="max-w-4xl mx-auto px-6 sm:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-border/50">
            {highlights.map((h) => {
              const Icon = h.icon;
              return (
                <div key={h.label} className="py-6 text-center px-3">
                  <Icon className="w-5 h-5 text-primary mx-auto mb-2" />
                  <p className="text-sm font-semibold text-foreground">{h.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{h.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Content */}
      <section className="max-w-4xl mx-auto px-6 sm:px-8 py-12">
        <div className="space-y-6">
          {sections.map((section) => (
            <div key={section.number} className="flex gap-5 group">
              <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-primary/5 group-hover:bg-primary/10 flex items-center justify-center transition-colors">
                <span className="text-sm font-bold text-primary">{section.number}</span>
              </div>
              <div className="flex-1 pb-6 border-b border-border/30 last:border-0">
                <h2 className="text-base font-semibold text-foreground mb-2">{section.title}</h2>
                {section.content && (
                  <p className="text-sm text-muted-foreground leading-relaxed">{section.content}</p>
                )}
                {section.items && (
                  <ul className="space-y-2">
                    {section.items.map((item, j) => (
                      <li key={j} className="flex items-start gap-2 text-sm text-muted-foreground">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-10 text-center">
          <p className="text-sm text-muted-foreground">
            Questions about these terms?{" "}
            <Link href="/contact" className="text-primary hover:underline font-medium">Contact us</Link>
            {" "}or email{" "}
            <a href="mailto:hello@havyn.homes" className="text-primary hover:underline font-medium">hello@havyn.homes</a>
          </p>
        </div>
      </section>
    </div>
  );
};

export default TermsPage;
