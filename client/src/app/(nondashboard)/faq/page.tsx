"use client";

import { useState } from "react";
import { ChevronDown, HelpCircle, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";

const categories = [
  {
    name: "Getting Started",
    faqs: [
      {
        q: "How does Havyn verify properties?",
        a: "All properties go through a review process before being listed. Agents and landlords must verify their identity through Smile Identity (NIN + selfie). Landlords can also submit ownership documents (C of O, Deed of Assignment) for an additional verification badge.",
      },
      {
        q: "Is Havyn free to use for tenants?",
        a: "Yes! Browsing, searching, and applying for properties is completely free for tenants. You only pay when you're ready to move forward with a lease — application fees and rent are paid securely via Paystack.",
      },
      {
        q: "What's the difference between a landlord and an agent?",
        a: "A landlord owns the property. An agent (manager) manages the property on behalf of the landlord. Landlords can self-manage or assign an agent. Agents can manage properties for multiple landlords.",
      },
    ],
  },
  {
    name: "Payments & Billing",
    faqs: [
      {
        q: "How do payments work?",
        a: "All payments are processed through Paystack, Nigeria's leading payment gateway. We support bank transfers, card payments, and USSD. Your money is secure and traceable.",
      },
      {
        q: "How do I get a refund?",
        a: "Refund eligibility depends on the property's cancellation policy and the type of payment. You can request a refund from your dashboard. Our team reviews all requests within 2-3 business days.",
      },
    ],
  },
  {
    name: "Listings & Bookings",
    faqs: [
      {
        q: "Can I list a shortlet on Havyn?",
        a: "Yes! Properties can be listed as long-term rentals, shortlets (short stays), or both. Shortlets support nightly pricing, instant booking, and flexible cancellation policies.",
      },
      {
        q: "What cities does Havyn cover?",
        a: "We currently cover Lagos, Abuja, Port Harcourt, Ibadan, Enugu, Benin City, Kaduna, Kano, and other major Nigerian cities. We're expanding rapidly.",
      },
      {
        q: "How long does it take for my listing to go live?",
        a: "Verified agents and landlords get their listings auto-approved and live instantly. Unverified users' listings go through a manual review which typically takes 1-2 business days.",
      },
    ],
  },
];

const FaqPage = () => {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const filteredCategories = searchQuery.trim()
    ? categories
        .map((cat) => ({
          ...cat,
          faqs: cat.faqs.filter(
            (faq) =>
              faq.q.toLowerCase().includes(searchQuery.toLowerCase()) ||
              faq.a.toLowerCase().includes(searchQuery.toLowerCase())
          ),
        }))
        .filter((cat) => cat.faqs.length > 0)
    : categories;

  return (
    <div className="min-h-screen">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 via-white to-white dark:from-blue-950/20 dark:via-background dark:to-background">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-40 -right-40 w-80 h-80 bg-blue-100/50 dark:bg-blue-900/20 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-4xl mx-auto px-6 sm:px-8 pt-20 pb-12">
          <div className="inline-flex items-center gap-2 bg-primary/10 rounded-full px-4 py-1.5 mb-5">
            <HelpCircle className="w-4 h-4 text-primary" />
            <span className="text-xs font-semibold text-primary uppercase tracking-wider">FAQ</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-foreground leading-tight">
            Frequently asked questions
          </h1>
          <p className="mt-4 text-muted-foreground text-lg max-w-2xl">
            Everything you need to know about using Havyn. Can&apos;t find what you&apos;re looking for?{" "}
            <Link href="/contact" className="text-primary hover:underline">Contact us</Link>.
          </p>

          {/* Search */}
          <div className="relative mt-8 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search questions..."
              className="w-full pl-11 pr-4 h-12 rounded-xl bg-card border border-border/50 text-sm text-foreground placeholder:text-muted-foreground focus:ring-2 focus:ring-primary/30 focus:outline-none transition-shadow"
            />
          </div>
        </div>
      </section>

      {/* Content */}
      <section className="max-w-4xl mx-auto px-6 sm:px-8 py-12">
        {filteredCategories.length === 0 ? (
          <div className="text-center py-16">
            <HelpCircle className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-foreground font-medium">No results found</p>
            <p className="text-sm text-muted-foreground mt-1">Try a different search term or <Link href="/contact" className="text-primary hover:underline">contact us</Link>.</p>
          </div>
        ) : (
          <div className="space-y-10">
            {filteredCategories.map((category) => (
              <div key={category.name}>
                <h2 className="text-xs font-semibold text-primary uppercase tracking-widest mb-4">{category.name}</h2>
                <div className="space-y-2">
                  {category.faqs.map((faq, i) => {
                    const key = `${category.name}-${i}`;
                    const isOpen = openKey === key;
                    return (
                      <div key={key} className="bg-card border border-border/50 rounded-xl overflow-hidden hover:shadow-sm transition-shadow">
                        <button
                          onClick={() => setOpenKey(isOpen ? null : key)}
                          className="w-full flex items-center justify-between p-5 text-left cursor-pointer"
                        >
                          <span className="text-sm font-medium text-foreground pr-4">{faq.q}</span>
                          <ChevronDown className={cn("w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-200", isOpen && "rotate-180")} />
                        </button>
                        <div className={cn("overflow-hidden transition-all duration-200", isOpen ? "max-h-96" : "max-h-0")}>
                          <div className="px-5 pb-5 pt-0">
                            <p className="text-sm text-muted-foreground leading-relaxed">{faq.a}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* CTA */}
        <div className="mt-14 bg-gradient-to-br from-blue-600 to-blue-500 dark:from-blue-700 dark:to-blue-600 rounded-2xl p-8 sm:p-10 text-center text-white">
          <h3 className="text-xl font-bold mb-2">Still have questions?</h3>
          <p className="text-sm text-blue-100 mb-5 max-w-md mx-auto">
            Our team is here to help. Reach out and we&apos;ll get back to you within 24 hours.
          </p>
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 bg-white text-blue-600 font-semibold px-6 py-3 rounded-xl hover:bg-blue-50 transition-colors text-sm"
          >
            Contact Support
          </Link>
        </div>
      </section>
    </div>
  );
};

export default FaqPage;
