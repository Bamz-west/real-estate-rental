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
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" fill="none" className="w-11 h-11">
              <g transform="translate(30, 30)">
                <rect x="22" y="12" width="76" height="76" rx="18" fill="#ffffff"/>
                <rect x="2" y="46" width="44" height="44" rx="11" fill="#ffffff" opacity="0.55"/>
                <rect x="20" y="46" width="4" height="44" fill="#1a365d"/>
                <circle cx="76" cy="34" r="5" fill="#1a365d"/>
              </g>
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
