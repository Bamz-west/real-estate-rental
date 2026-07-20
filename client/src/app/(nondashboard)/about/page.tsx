import Link from "next/link";
import { HavynMark } from "@/components/HavynLogo";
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
      <section className="bg-muted/30 dark:bg-muted/10 border-b border-border/50">
        <div className="max-w-6xl mx-auto px-6 sm:px-8 pt-20 pb-16">
          <div className="flex items-center gap-2.5 mb-6">
            <HavynMark size={24} />
            <span className="text-sm font-semibold text-primary">About Havyn</span>
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-foreground leading-[1.1] max-w-3xl tracking-tight">
            Renting in Nigeria, without the guesswork.
          </h1>

          <p className="mt-6 text-lg sm:text-xl text-muted-foreground max-w-2xl leading-relaxed">
            Havyn is a rental marketplace for tenants, agents, and landlords.
            Listings are checked against ownership documents, payments run
            through Paystack with receipts, and deposits sit in escrow.
          </p>
        </div>
      </section>

      {/* Mission Section */}
      <section className="max-w-6xl mx-auto px-6 sm:px-8 py-20">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-20 items-center">
          <div>
            <h2 className="text-3xl sm:text-4xl font-bold text-foreground leading-tight">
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
          <div className="mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold text-foreground">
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
          <h2 className="text-3xl sm:text-4xl font-bold text-foreground">
            Where we are today
          </h2>
          <p className="text-muted-foreground mt-3 max-w-lg mx-auto">
            Live in four cities. We add a city once we can verify listings there
            properly, not before.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          {["Lagos", "Abuja", "Ibadan", "Abeokuta"].map((city) => (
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
      <section className="bg-primary-950">
        <div className="max-w-4xl mx-auto px-6 sm:px-8 py-20 text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-white leading-tight">
            Ready to find your next home?
          </h2>
          <p className="text-white/70 mt-4 text-lg max-w-xl mx-auto">
            Browse verified listings, or write to us if you have questions
            before you start.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/search"
              className="inline-flex items-center justify-center gap-2 bg-white text-primary-950 font-semibold px-8 py-3.5 rounded-xl hover:bg-white/90 transition-colors text-sm"
            >
              Browse Properties
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center justify-center gap-2 border border-white/25 text-white font-semibold px-8 py-3.5 rounded-xl hover:bg-white/10 transition-colors text-sm"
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
