"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

// Admin entries match server/prisma/seedData/admin.json. The `role` field
// here is the Cognito-style coarse role used by authMiddleware; the DB
// `Admin.role` (SuperAdmin / Admin / FinanceAdmin / SupportAdmin) is what
// adminRoleMiddleware enforces — shown here as `tier` so the dev knows which
// identity to pick for the route they're testing.
const DEV_USERS = [
  { id: "tnt-cog-001", name: "Oluwaseun Adeyinka", role: "tenant", email: "seun.adeyinka@gmail.com" },
  { id: "tnt-cog-002", name: "Ngozi Obi", role: "tenant", email: "ngozi.obi@gmail.com" },
  { id: "tnt-cog-003", name: "Tunde Bakare", role: "tenant", email: "tunde.bakare@yahoo.com" },
  { id: "mgr-cog-001", name: "Adebayo Ogunlesi", role: "manager", email: "adebayo@havyn.ng" },
  { id: "mgr-cog-002", name: "Chioma Eze", role: "manager", email: "chioma@havyn.ng" },
  { id: "mgr-cog-003", name: "Emeka Okafor", role: "manager", email: "emeka@havyn.ng" },
  { id: "lnd-cog-001", name: "Chief Babatunde Ajayi", role: "landlord", email: "babatunde@havyn.ng" },
  { id: "lnd-cog-002", name: "Alhaja Funmilayo Dosunmu", role: "landlord", email: "funmilayo@havyn.ng" },
  { id: "adm-cog-001", name: "Adeolu Fabamise", role: "admin", tier: "SuperAdmin", email: "fabamiseadeolu@gmail.com" },
  { id: "adm-cog-002", name: "Backup SuperAdmin", role: "admin", tier: "SuperAdmin", email: "deolubamise@gmail.com" },
  { id: "adm-cog-003", name: "Shade Olusanya", role: "admin", tier: "Admin", email: "shade@havyn.ng" },
  { id: "adm-cog-004", name: "Tayo Okeowo", role: "admin", tier: "FinanceAdmin", email: "tayo@havyn.ng" },
  { id: "adm-cog-005", name: "Bisi Adekunle", role: "admin", tier: "SupportAdmin", email: "bisi@havyn.ng" },
  { id: "adm-cog-006", name: "Ifeoma Nwosu", role: "admin", tier: "PropertyOps", email: "ops@havyn.ng" },
];

const DevLoginPage = () => {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);

  if (process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS !== "true") {
    return <div className="p-8 text-red-600 font-bold">Dev login is disabled. Set NEXT_PUBLIC_DEV_AUTH_BYPASS=true</div>;
  }

  const handleLogin = () => {
    const user = DEV_USERS.find((u) => u.id === selected);
    if (!user) return;
    localStorage.setItem("dev_user", JSON.stringify({ id: user.id, role: user.role }));
    // PropertyOps admins land in the Ops Console (no platform dashboard access).
    const adminHome = user.tier === "PropertyOps" ? "/admin/ops" : "/admin/dashboard";
    window.location.href = user.role === "admin" ? adminHome : user.role === "manager" ? "/managers/properties" : user.role === "landlord" ? "/landlords/properties" : "/tenants/favorites";
  };

  const handleLogout = () => {
    localStorage.removeItem("dev_user");
    window.location.href = "/";
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="bg-card rounded-xl shadow-lg p-8 max-w-md w-full border border-border/50">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-foreground">Dev Login</h1>
          <p className="text-sm text-orange-600 mt-1">Development mode — no Cognito required</p>
        </div>

        <div className="space-y-2 mb-6">
          <p className="text-sm font-semibold text-muted-foreground uppercase">Tenants</p>
          {DEV_USERS.filter((u) => u.role === "tenant").map((user) => (
            <button
              key={user.id}
              onClick={() => setSelected(user.id)}
              className={`w-full text-left p-3 rounded-lg border transition ${
                selected === user.id ? "border-primary-600 bg-primary-50" : "border-border/50 hover:border-border"
              }`}
            >
              <p className="font-medium text-foreground">{user.name}</p>
              <p className="text-xs text-muted-foreground">{user.email}</p>
            </button>
          ))}

          <p className="text-sm font-semibold text-muted-foreground uppercase pt-3">Managers</p>
          {DEV_USERS.filter((u) => u.role === "manager").map((user) => (
            <button
              key={user.id}
              onClick={() => setSelected(user.id)}
              className={`w-full text-left p-3 rounded-lg border transition ${
                selected === user.id ? "border-primary-600 bg-primary-50" : "border-border/50 hover:border-border"
              }`}
            >
              <p className="font-medium text-foreground">{user.name}</p>
              <p className="text-xs text-muted-foreground">{user.email}</p>
            </button>
          ))}

          <p className="text-sm font-semibold text-muted-foreground uppercase pt-3">Landlords</p>
          {DEV_USERS.filter((u) => u.role === "landlord").map((user) => (
            <button
              key={user.id}
              onClick={() => setSelected(user.id)}
              className={`w-full text-left p-3 rounded-lg border transition ${
                selected === user.id ? "border-primary-600 bg-primary-50" : "border-border/50 hover:border-border"
              }`}
            >
              <p className="font-medium text-foreground">{user.name}</p>
              <p className="text-xs text-muted-foreground">{user.email}</p>
            </button>
          ))}

          <p className="text-sm font-semibold text-muted-foreground uppercase pt-3">Admins</p>
          {DEV_USERS.filter((u) => u.role === "admin").map((user) => (
            <button
              key={user.id}
              onClick={() => setSelected(user.id)}
              className={`w-full text-left p-3 rounded-lg border transition ${
                selected === user.id ? "border-primary-600 bg-primary-50" : "border-border/50 hover:border-border"
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="font-medium text-foreground">{user.name}</p>
                {user.tier && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-primary-100 text-primary-700 uppercase tracking-wide">
                    {user.tier}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{user.email}</p>
            </button>
          ))}
        </div>

        <div className="flex gap-3">
          <Button onClick={handleLogin} disabled={!selected} className="flex-1 bg-primary-700 text-white rounded-xl">
            Login as Selected User
          </Button>
          <Button variant="outline" onClick={handleLogout} className="rounded-xl">
            Logout
          </Button>
        </div>
      </div>
    </div>
  );
};

export default DevLoginPage;
