import Image from "next/image";
import Link from "next/link";
import {
  ShieldCheck,
  CreditCard,
  FileText,
  MapPin,
  Users,
  Building2,
  ArrowRight,
  Fingerprint,
  Home,
} from "lucide-react";

const stats = [
  { value: "9+", label: "Cities Covered" },
  { value: "24/7", label: "Platform Access" },
  { value: "100%", label: "Verified Agents" },
  { value: "0", label: "Hidden Fees" },
];

const values = [
  {
    icon: ShieldCheck,
    title: "Trust First",
    description:
      "Every agent and landlord is identity-verified. Every listing is reviewed. We don't cut corners on safety.",
  },
  {
    icon: Users,
    title: "People Over Profit",
    description:
      "We built Havyn because the Nigerian rental market deserves better. Tenants, agents, and landlords all win.",
  },
  {
    icon: MapPin,
    title: "Built for Nigeria",
    description:
      "From Naira-native pricing to NIN verification, every feature is designed for the Nigerian rental experience.",
  },
];

const AboutPage = () => {
  return (
    <div className="min-h-screen">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 via-white to-white dark:from-blue-950/20 dark:via-background dark:to-background">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-40 -right-40 w-80 h-80 bg-blue-100/50 dark:bg-blue-900/20 rounded-full blur-3xl" />
          <div className="absolute -bottom-20 -left-20 w-60 h-60 bg-primary/5 rounded-full blur-3xl" />
        </div>

        <div className="relative max-w-6xl mx-auto px-6 sm:px-8 pt-20 pb-16">
          <div className="flex items-center gap-2.5 mb-6">
            <Image src="/havyn-icon.svg" alt="Havyn" width={28} height={28} />
            <span
              className="text-sm font-semibold text-primary tracking-wide uppercase"
              style={{ fontFamily: "var(--font-dm-sans)" }}
            >
              About Havyn
            </span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-foreground leading-[1.1] max-w-3xl tracking-tight">
            Renting in Nigeria,{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-blue-400 dark:from-blue-400 dark:to-blue-300">
              reimagined.
            </span>
          </h1>

          <p className="mt-6 text-lg sm:text-xl text-muted-foreground max-w-2xl leading-relaxed">
            Havyn is a trusted rental marketplace connecting tenants, agents, and
            landlords across Nigeria &mdash; with verified listings, secure payments,
            and zero guesswork.
          </p>
        </div>
      </section>

      {/* Stats Bar */}
      <section className="border-y border-border/50 bg-muted/30 dark:bg-muted/10">
        <div className="max-w-6xl mx-auto px-6 sm:px-8">
          <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-border/50">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="py-8 sm:py-10 text-center"
              >
                <p className="text-3xl sm:text-4xl font-bold text-foreground tracking-tight">
                  {stat.value}
                </p>
                <p className="text-sm text-muted-foreground mt-1">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Mission Section */}
      <section className="max-w-6xl mx-auto px-6 sm:px-8 py-20">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
          <div>
            <span className="text-xs font-semibold text-primary uppercase tracking-widest">
              Our Mission
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold text-foreground mt-3 leading-tight">
              No more scams.
              <br />
              No more surprises.
            </h2>
            <p className="mt-5 text-muted-foreground leading-relaxed text-base sm:text-lg">
              We&apos;re building a rental experience where every listing is verified,
              every agent is accountable, and every tenant can move in with
              confidence. Havyn exists because the Nigerian rental market deserves
              transparency, security, and respect.
            </p>
          </div>

          {/* Bento Grid — What We Do */}
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 bg-gradient-to-br from-blue-600 to-blue-500 dark:from-blue-700 dark:to-blue-600 rounded-2xl p-6 text-white">
              <Home className="w-6 h-6 mb-3 opacity-80" />
              <p className="font-semibold text-lg">Verified Listings</p>
              <p className="text-sm text-blue-100 mt-1 leading-relaxed">
                Every property goes through a review process. No fake listings, no
                phantom addresses.
              </p>
            </div>

            <div className="bg-card border border-border/50 rounded-2xl p-5 hover:shadow-md transition-shadow">
              <Fingerprint className="w-5 h-5 text-primary mb-2.5" />
              <p className="font-semibold text-sm text-foreground">ID Verification</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                NIN + selfie via Smile Identity
              </p>
            </div>

            <div className="bg-card border border-border/50 rounded-2xl p-5 hover:shadow-md transition-shadow">
              <CreditCard className="w-5 h-5 text-primary mb-2.5" />
              <p className="font-semibold text-sm text-foreground">Secure Payments</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Paystack-powered, fully traceable
              </p>
            </div>

            <div className="bg-card border border-border/50 rounded-2xl p-5 hover:shadow-md transition-shadow">
              <FileText className="w-5 h-5 text-primary mb-2.5" />
              <p className="font-semibold text-sm text-foreground">Digital Leases</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                E-acceptance, PDF download
              </p>
            </div>

            <div className="bg-card border border-border/50 rounded-2xl p-5 hover:shadow-md transition-shadow">
              <Building2 className="w-5 h-5 text-primary mb-2.5" />
              <p className="font-semibold text-sm text-foreground">Long &amp; Short Stays</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Rentals and shortlets in one place
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Values Section */}
      <section className="bg-muted/30 dark:bg-muted/10 border-y border-border/50">
        <div className="max-w-6xl mx-auto px-6 sm:px-8 py-20">
          <div className="text-center mb-14">
            <span className="text-xs font-semibold text-primary uppercase tracking-widest">
              Our Values
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold text-foreground mt-3">
              What drives us
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {values.map((value) => {
              const Icon = value.icon;
              return (
                <div
                  key={value.title}
                  className="bg-card border border-border/50 rounded-2xl p-8 hover:shadow-lg hover:-translate-y-1 transition-all duration-300"
                >
                  <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mb-5">
                    <Icon className="w-6 h-6 text-primary" />
                  </div>
                  <h3 className="text-lg font-semibold text-foreground">
                    {value.title}
                  </h3>
                  <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                    {value.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Cities Section */}
      <section className="max-w-6xl mx-auto px-6 sm:px-8 py-20">
        <div className="text-center mb-10">
          <span className="text-xs font-semibold text-primary uppercase tracking-widest">
            Coverage
          </span>
          <h2 className="text-3xl sm:text-4xl font-bold text-foreground mt-3">
            Across Nigeria
          </h2>
          <p className="text-muted-foreground mt-3 max-w-lg mx-auto">
            Available in major cities and expanding rapidly.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          {[
            "Lagos",
            "Abuja",
            "Port Harcourt",
            "Ibadan",
            "Enugu",
            "Benin City",
            "Kaduna",
            "Kano",
            "Lekki",
          ].map((city) => (
            <span
              key={city}
              className="px-5 py-2.5 rounded-full bg-card border border-border/50 text-sm font-medium text-foreground hover:border-primary/50 hover:bg-primary/5 transition-colors cursor-default"
            >
              {city}
            </span>
          ))}
        </div>
      </section>

      {/* CTA Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-blue-600 via-blue-500 to-blue-700 dark:from-blue-800 dark:via-blue-700 dark:to-blue-900">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-0 right-0 w-96 h-96 bg-white/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3" />
          <div className="absolute bottom-0 left-0 w-72 h-72 bg-blue-400/10 rounded-full blur-3xl translate-y-1/2 -translate-x-1/4" />
        </div>

        <div className="relative max-w-4xl mx-auto px-6 sm:px-8 py-20 text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-white leading-tight">
            Ready to find your next home?
          </h2>
          <p className="text-blue-100 mt-4 text-lg max-w-xl mx-auto">
            Join thousands of tenants, agents, and landlords already using Havyn to
            rent smarter.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/search"
              className="inline-flex items-center justify-center gap-2 bg-white text-blue-600 font-semibold px-8 py-3.5 rounded-xl hover:bg-blue-50 transition-colors text-sm"
            >
              Browse Properties
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center justify-center gap-2 border-2 border-white/30 text-white font-semibold px-8 py-3.5 rounded-xl hover:bg-white/10 transition-colors text-sm"
            >
              Contact Us
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};

export default AboutPage;
