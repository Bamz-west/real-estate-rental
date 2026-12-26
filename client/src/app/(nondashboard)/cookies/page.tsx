import { Cookie, Lock, BarChart3, Settings, Globe, Mail } from "lucide-react";
import Link from "next/link";

const cookieTypes = [
  {
    icon: Lock,
    title: "Essential Cookies",
    required: true,
    description: "Required for the platform to function. They handle authentication, session management, and security.",
    cookies: [
      { name: "Authentication tokens", detail: "Keep you signed in via Supabase Auth (stored in your browser's local storage)" },
      { name: "CSRF protection", detail: "Prevent cross-site request forgery" },
    ],
  },
  {
    icon: Settings,
    title: "Functional Cookies",
    required: false,
    description: "Remember your preferences to provide a better experience.",
    cookies: [
      { name: "Theme preference", detail: "Remember your light/dark mode choice" },
      { name: "Search filters", detail: "Persist your last search criteria" },
      { name: "Map state", detail: "Remember your last map position and zoom level" },
    ],
  },
  {
    icon: BarChart3,
    title: "Analytics Cookies",
    required: false,
    description: "Help us understand how users interact with our platform. Data is aggregated and anonymous.",
    cookies: [
      { name: "Page views", detail: "Track which pages are most visited" },
      { name: "Feature usage", detail: "Understand which tools are most helpful" },
    ],
  },
];

const thirdParty = [
  { name: "Paystack", purpose: "Payment processing" },
  { name: "Google Maps", purpose: "Map and location services" },
  { name: "Mapbox", purpose: "Map rendering and geocoding" },
];

const CookiesPage = () => {
  return (
    <div className="min-h-screen">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 via-white to-white dark:from-blue-950/20 dark:via-background dark:to-background">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-40 right-0 w-80 h-80 bg-blue-100/50 dark:bg-blue-900/20 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-4xl mx-auto px-6 sm:px-8 pt-20 pb-12">
          <div className="inline-flex items-center gap-2 bg-primary/10 rounded-full px-4 py-1.5 mb-5">
            <Cookie className="w-4 h-4 text-primary" />
            <span className="text-xs font-semibold text-primary uppercase tracking-wider">Cookie Policy</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-foreground leading-tight">
            How we use cookies
          </h1>
          <p className="mt-4 text-muted-foreground text-lg max-w-2xl">
            Cookies are small text files stored on your device. We use them to keep you signed in, remember your preferences, and improve your experience.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">Last updated: March 2026</p>
        </div>
      </section>

      {/* Cookie Types */}
      <section className="max-w-4xl mx-auto px-6 sm:px-8 py-12">
        <div className="space-y-6">
          {cookieTypes.map((type) => {
            const Icon = type.icon;
            return (
              <div key={type.title} className="bg-card border border-border/50 rounded-2xl p-6 sm:p-8 hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                      <Icon className="w-5 h-5 text-primary" />
                    </div>
                    <h2 className="text-lg font-semibold text-foreground">{type.title}</h2>
                  </div>
                  {type.required ? (
                    <span className="text-xs font-medium text-primary bg-primary/10 px-3 py-1 rounded-full">Required</span>
                  ) : (
                    <span className="text-xs font-medium text-muted-foreground bg-muted px-3 py-1 rounded-full">Optional</span>
                  )}
                </div>

                <p className="text-sm text-muted-foreground mb-4">{type.description}</p>

                <div className="space-y-2">
                  {type.cookies.map((cookie) => (
                    <div key={cookie.name} className="flex items-start gap-3 py-2 px-3 rounded-lg bg-muted/30 dark:bg-muted/10">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 flex-shrink-0" />
                      <div>
                        <span className="text-sm font-medium text-foreground">{cookie.name}</span>
                        <span className="text-sm text-muted-foreground"> — {cookie.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Third-Party Cookies */}
        <div className="mt-8 bg-card border border-border/50 rounded-2xl p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <Globe className="w-5 h-5 text-primary" />
            </div>
            <h2 className="text-lg font-semibold text-foreground">Third-Party Cookies</h2>
          </div>
          <p className="text-sm text-muted-foreground mb-4">Some services we integrate with may set their own cookies:</p>
          <div className="grid sm:grid-cols-3 gap-3">
            {thirdParty.map((tp) => (
              <div key={tp.name} className="rounded-xl bg-muted/30 dark:bg-muted/10 p-4 text-center">
                <p className="text-sm font-semibold text-foreground">{tp.name}</p>
                <p className="text-xs text-muted-foreground mt-1">{tp.purpose}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Managing Cookies */}
        <div className="mt-8 bg-gradient-to-br from-blue-600 to-blue-500 dark:from-blue-700 dark:to-blue-600 rounded-2xl p-6 sm:p-8 text-white">
          <h3 className="font-semibold text-lg mb-2">Managing Cookies</h3>
          <p className="text-sm text-blue-100 leading-relaxed">
            You can manage cookies through your browser settings. Most browsers let you block or delete cookies. Note that disabling essential cookies may prevent you from using certain features of the platform.
          </p>
        </div>

        <div className="mt-8 text-center">
          <p className="text-sm text-muted-foreground">
            Questions about cookies?{" "}
            <Link href="/contact" className="text-primary hover:underline font-medium">Contact us</Link>
            {" "}or email{" "}
            <a href="mailto:hello@havyn.homes" className="text-primary hover:underline font-medium">hello@havyn.homes</a>
          </p>
        </div>
      </section>
    </div>
  );
};

export default CookiesPage;
