import { Shield, Eye, CreditCard, Users, Clock, Lock, Mail } from "lucide-react";
import Link from "next/link";

const sections = [
  {
    icon: Eye,
    title: "Information We Collect",
    content: (
      <>
        <p>We collect information you provide directly, including your name, email address, phone number, government-issued ID (NIN), address, and payment details.</p>
        <p className="mt-2">We also collect usage data such as pages visited, search queries, and device information to improve your experience.</p>
      </>
    ),
  },
  {
    icon: Shield,
    title: "How We Use Your Information",
    items: [
      "Create and manage your account",
      "Verify your identity via Smile Identity",
      "Process payments through Paystack",
      "Match you with properties and facilitate lease agreements",
      "Send transactional emails (application updates, payment receipts, lease documents)",
      "Improve our platform and services",
    ],
  },
  {
    icon: Lock,
    title: "Identity Verification",
    content: (
      <p>We use Smile Identity for NIN-based identity verification. Your NIN and selfie are processed by Smile Identity under their privacy policy. We store verification status but do not retain raw biometric data on our servers.</p>
    ),
  },
  {
    icon: CreditCard,
    title: "Payment Data",
    content: (
      <p>Payments are processed by Paystack. We do not store your full card details. Paystack handles all payment data in compliance with PCI DSS standards.</p>
    ),
  },
  {
    icon: Users,
    title: "Data Sharing",
    content: (
      <>
        <p>We share your information only with:</p>
        <ul className="mt-2 space-y-1.5">
          <li className="flex items-start gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
            <span>Property agents and landlords (limited contact details for lease purposes)</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
            <span>Smile Identity (for verification)</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
            <span>Paystack (for payment processing)</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
            <span>AWS (for hosting and file storage)</span>
          </li>
        </ul>
        <p className="mt-3 font-medium text-foreground">We do not sell your personal data to third parties.</p>
      </>
    ),
  },
  {
    icon: Clock,
    title: "Data Retention",
    content: (
      <p>We retain your data for as long as your account is active. Lease records are kept for 7 years for legal compliance. You may request deletion of your account and associated data at any time.</p>
    ),
  },
];

const PrivacyPage = () => {
  return (
    <div className="min-h-screen">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 via-white to-white dark:from-blue-950/20 dark:via-background dark:to-background">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-40 -right-40 w-80 h-80 bg-blue-100/50 dark:bg-blue-900/20 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-4xl mx-auto px-6 sm:px-8 pt-20 pb-12">
          <div className="inline-flex items-center gap-2 bg-primary/10 rounded-full px-4 py-1.5 mb-5">
            <Shield className="w-4 h-4 text-primary" />
            <span className="text-xs font-semibold text-primary uppercase tracking-wider">Privacy Policy</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-foreground leading-tight">
            Your privacy matters to us
          </h1>
          <p className="mt-4 text-muted-foreground text-lg max-w-2xl">
            We&apos;re committed to protecting your personal information. Here&apos;s exactly how we collect, use, and safeguard your data.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">Last updated: March 2026</p>
        </div>
      </section>

      {/* Content */}
      <section className="max-w-4xl mx-auto px-6 sm:px-8 py-12">
        <div className="space-y-8">
          {sections.map((section, i) => {
            const Icon = section.icon;
            return (
              <div key={i} className="bg-card border border-border/50 rounded-2xl p-6 sm:p-8 hover:shadow-md transition-shadow">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Icon className="w-5 h-5 text-primary" />
                  </div>
                  <div className="flex-1">
                    <h2 className="text-lg font-semibold text-foreground mb-3">{section.title}</h2>
                    <div className="text-sm text-muted-foreground leading-relaxed">
                      {section.content}
                      {section.items && (
                        <ul className="space-y-2">
                          {section.items.map((item, j) => (
                            <li key={j} className="flex items-start gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Your Rights + Security + Contact */}
        <div className="grid sm:grid-cols-2 gap-4 mt-8">
          <div className="bg-gradient-to-br from-blue-600 to-blue-500 dark:from-blue-700 dark:to-blue-600 rounded-2xl p-6 text-white">
            <h3 className="font-semibold text-lg mb-2">Your Rights</h3>
            <p className="text-sm text-blue-100 leading-relaxed">
              You have the right to access, correct, or delete your personal data. You may also withdraw consent for marketing communications at any time.
            </p>
          </div>
          <div className="bg-card border border-border/50 rounded-2xl p-6">
            <Lock className="w-5 h-5 text-primary mb-2" />
            <h3 className="font-semibold text-foreground mb-2">Security</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              We implement industry-standard security including encryption in transit (TLS), secure authentication via Supabase Auth, and strict access controls.
            </p>
          </div>
        </div>

        <div className="mt-8 text-center">
          <p className="text-sm text-muted-foreground">
            Questions about privacy?{" "}
            <Link href="/contact" className="text-primary hover:underline font-medium">Contact us</Link>
            {" "}or email{" "}
            <a href="mailto:hello@havyn.homes" className="text-primary hover:underline font-medium">hello@havyn.homes</a>
          </p>
        </div>
      </section>
    </div>
  );
};

export default PrivacyPage;
