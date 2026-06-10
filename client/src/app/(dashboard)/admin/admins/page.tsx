"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import {
  useGetAdminsQuery,
  useGetAdminInvitationsQuery,
  useCreateAdminInvitationMutation,
  useRevokeAdminInvitationMutation,
  useActivateAdminInvitationMutation,
  useDeactivateAdminMutation,
  useReactivateAdminMutation,
  useChangeAdminRoleMutation,
} from "@/state/api";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { UserPlus, ShieldCheck, ShieldOff, RefreshCw, Trash2, CheckCircle2 } from "lucide-react";

const ROLES = ["SuperAdmin", "Admin", "FinanceAdmin", "SupportAdmin", "PropertyOps"] as const;

const ROLE_LABELS: Record<(typeof ROLES)[number], string> = {
  SuperAdmin: "Super Admin",
  Admin: "Admin",
  FinanceAdmin: "Finance Admin",
  SupportAdmin: "Support Admin",
  PropertyOps: "Property Ops",
};

const statusBadge = (status: string) => {
  const map: Record<string, string> = {
    Pending: "bg-amber-50 text-amber-700",
    PendingActivation: "bg-blue-50 text-blue-700",
    Active: "bg-emerald-50 text-emerald-700",
    Expired: "bg-muted text-muted-foreground",
    Revoked: "bg-rose-50 text-rose-700",
  };
  return `text-xs font-medium px-2 py-0.5 rounded ${map[status] ?? "bg-muted text-muted-foreground"}`;
};

const AdminAdminsPage = () => {
  const { data: admins = [], isLoading: loadingAdmins } = useGetAdminsQuery();
  const { data: invitations = [], isLoading: loadingInvites } = useGetAdminInvitationsQuery();
  const [createInvite, { isLoading: creating }] = useCreateAdminInvitationMutation();
  const [revokeInvite] = useRevokeAdminInvitationMutation();
  const [activateInvite] = useActivateAdminInvitationMutation();
  const [deactivateAdmin] = useDeactivateAdminMutation();
  const [reactivateAdmin] = useReactivateAdminMutation();
  const [changeRole] = useChangeAdminRoleMutation();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<typeof ROLES[number]>("Admin");

  const onInvite = async () => {
    if (!email.trim()) return;
    try {
      await createInvite({ email: email.trim().toLowerCase(), role }).unwrap();
      setEmail("");
      setRole("Admin");
      setInviteOpen(false);
    } catch {
      // toast handled by RTK
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Admin Governance</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Manage admin team membership, tiers, and pending invitations.
          </p>
        </div>
        <Button onClick={() => setInviteOpen((v) => !v)} className="bg-primary-700 text-white rounded-xl">
          <UserPlus className="w-4 h-4 mr-2" />
          Invite Admin
        </Button>
      </div>

      {inviteOpen && (
        <div className="bg-card border border-border/50 rounded-xl p-5 shadow-sm space-y-3">
          <h3 className="font-semibold text-foreground">Send invitation</h3>
          <div className="grid sm:grid-cols-[1fr_180px_auto] gap-3">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@havyn.ng"
              className="w-full px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as typeof ROLES[number])}
              className="w-full px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
            <Button onClick={onInvite} disabled={creating || !email.trim()} className="bg-primary-700 text-white rounded-lg">
              Send invite
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            The invitee will receive an email with a 24-hour link. After they accept, a different SuperAdmin must
            activate the account (4-eyes).
          </p>
        </div>
      )}

      {/* Active admins */}
      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3">Admin team</h2>
        {loadingAdmins ? (
          <div className="py-8 flex items-center justify-center">
            <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <div className="bg-card border border-border/50 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Name</th>
                  <th className="text-left px-4 py-3 font-medium">Email</th>
                  <th className="text-left px-4 py-3 font-medium">Role</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-right px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {admins.map((a: any) => (
                  <tr key={a.cognitoId} className="border-t border-border/50">
                    <td className="px-4 py-3 text-foreground">{a.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{a.email}</td>
                    <td className="px-4 py-3">
                      <select
                        defaultValue={a.role}
                        onChange={(e) => changeRole({ cognitoId: a.cognitoId, role: e.target.value })}
                        className="text-xs px-2 py-1 rounded-lg border border-border/50 bg-background"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <span className={a.isActive ? "text-emerald-600 text-xs font-medium" : "text-rose-600 text-xs font-medium"}>
                        {a.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {a.isActive ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => deactivateAdmin(a.cognitoId)}
                          className="text-xs rounded-lg"
                        >
                          <ShieldOff className="w-3.5 h-3.5 mr-1" /> Deactivate
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => reactivateAdmin(a.cognitoId)}
                          className="text-xs rounded-lg"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 mr-1" /> Reactivate
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {admins.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No admins yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Invitations */}
      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-3">Invitations</h2>
        {loadingInvites ? (
          <div className="py-8 flex items-center justify-center">
            <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : invitations.length === 0 ? (
          <div className="bg-card border border-border/50 rounded-xl p-6 text-center text-sm text-muted-foreground">
            No invitations on record.
          </div>
        ) : (
          <div className="bg-card border border-border/50 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Email</th>
                  <th className="text-left px-4 py-3 font-medium">Role</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-left px-4 py-3 font-medium">Expires</th>
                  <th className="text-right px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invitations.map((inv: any) => (
                  <tr key={inv.id} className="border-t border-border/50">
                    <td className="px-4 py-3 text-foreground">{inv.email}</td>
                    <td className="px-4 py-3 text-muted-foreground">{inv.role}</td>
                    <td className="px-4 py-3"><span className={statusBadge(inv.status)}>{inv.status}</span></td>
                    <td className="px-4 py-3 text-muted-foreground">{new Date(inv.expiresAt).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {inv.status === "PendingActivation" && (
                        <Button
                          size="sm"
                          onClick={() => activateInvite(inv.id)}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs rounded-lg"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Activate
                        </Button>
                      )}
                      {(inv.status === "Pending" || inv.status === "PendingActivation") && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => revokeInvite({ id: inv.id })}
                          className="text-xs rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1" /> Revoke
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

const AdminAdminsPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin"]}>
    <AdminAdminsPage />
  </RequireAdminTier>
);

export default AdminAdminsPageGuarded;
