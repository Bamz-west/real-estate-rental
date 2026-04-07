import Link from "next/link";
import { Building2, Shield, Star, MapPin, ArrowLeft } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex bg-background">
      {/* Left panel — Brand showcase (hidden on mobile) */}
      <div className="hidden lg:flex lg:w-[45%] xl:w-[50%] relative overflow-hidden bg-[#1a365d]">
        {/* Background pattern */}
        <div className="absolute inset-0">
          <div className="absolute inset-0 bg-gradient-to-br from-[#1a365d] via-[#1e4976] to-[#234e82]" />
          <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-white/5 rounded-full -translate-y-1/2 translate-x-1/3" />
          <div className="absolute bottom-0 left-0 w-[400px] h-[400px] bg-white/5 rounded-full translate-y-1/3 -translate-x-1/4" />
          <div className="absolute top-1/2 left-1/3 w-48 h-48 bg-white/[0.03] rounded-2xl rotate-12" />
        </div>

        {/* Content */}
        <div className="relative z-10 flex flex-col justify-between p-12 xl:p-16 w-full">
          {/* Logo */}
          <div className="flex items-center gap-2.5">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none" className="w-11 h-11">
              <path d="M64 10L108 50V100C108 102.2 106.2 104 104 104H64V10Z" fill="#2e5a8a"/>
              <path d="M56 10L12 50V100C12 102.2 13.8 104 16 104H56V10Z" fill="#24466e"/>
              <path d="M56 10L64 10L108 50L100 50L60 16L20 50L12 50L56 10Z" fill="#c9a962"/>
              <rect x="58" y="10" width="4" height="94" fill="#c9a962" opacity="0.3"/>
              <path d="M36 104V70C36 61.2 43.2 54 52 54V104H36Z" fill="#c9a962"/>
              <rect x="72" y="58" width="12" height="12" rx="2" fill="#c9a962" opacity="0.5"/>
              <rect x="72" y="76" width="12" height="12" rx="2" fill="#c9a962" opacity="0.5"/>
            </svg>
            <span className="text-2xl font-bold text-white tracking-tight">havyn</span>
          </div>

          {/* Tagline */}
          <div className="flex-1 flex flex-col justify-center max-w-md">
            <h1 className="text-3xl xl:text-4xl font-bold text-white leading-tight">
              Find your perfect<br />home in Nigeria
            </h1>
            <p className="text-blue-200/80 mt-4 text-lg leading-relaxed">
              The trusted platform for renting, leasing, and managing properties across Nigerian cities.
            </p>

            {/* Feature highlights */}
            <div className="mt-10 space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
                  <Shield className="w-5 h-5 text-blue-300" />
                </div>
                <div>
                  <p className="text-white font-medium text-sm">Verified Properties</p>
                  <p className="text-blue-200/60 text-sm">KYC-verified landlords and agents</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
                  <MapPin className="w-5 h-5 text-blue-300" />
                </div>
                <div>
                  <p className="text-white font-medium text-sm">Major Cities</p>
                  <p className="text-blue-200/60 text-sm">Lagos, Abuja, Ibadan, Abeokuta & more</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
                  <Star className="w-5 h-5 text-blue-300" />
                </div>
                <div>
                  <p className="text-white font-medium text-sm">Secure Payments</p>
                  <p className="text-blue-200/60 text-sm">Paystack-powered rent transactions</p>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom trust */}
          <div className="flex items-center gap-2 text-blue-200/50 text-sm">
            <Building2 className="w-4 h-4" />
            <span>Trusted by tenants and landlords across Nigeria</span>
          </div>
        </div>
      </div>

      {/* Right panel — Auth form */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-8 relative">
        <Link
          href="/"
          className="absolute top-6 left-6 flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to home
        </Link>
        <div className="w-full max-w-[480px] bg-card rounded-xl border border-border/50 shadow-sm px-8 py-8 sm:px-10 sm:py-10 overflow-hidden">
          {children}
        </div>
      </div>
    </div>
  );
}
