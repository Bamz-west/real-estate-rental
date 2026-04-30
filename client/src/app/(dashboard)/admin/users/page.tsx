"use client";

import RequireAdminTier from "@/components/RequireAdminTier";

import {
  useGetAdminUsersQuery,
  useGetPendingVerificationsQuery,
  useVerifyUserMutationMutation,
  useBatchVerifyUsersMutation,
  useGetPendingAppealsQuery,
  useReviewAppealMutation,
} from "@/state/api";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, ShieldCheck, Shield, Users, Clock, CheckCircle, XCircle, FileText, Eye, Scale, Loader2 } from "lucide-react";
import { motion } from "framer-motion";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";

const AdminUsers = () => {
  const [activeTab, setActiveTab] = useState<"all" | "pending" | "appeals">("all");
  const [userType, setUserType] = useState<string>("");
  const [search, setSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const { data, isLoading } = useGetAdminUsersQuery({
    type: userType || undefined,
    search: searchQuery || undefined,
  });

  const { data: pendingData, isLoading: pendingLoading } = useGetPendingVerificationsQuery();
  const { data: pendingAppeals, isLoading: appealsLoading } = useGetPendingAppealsQuery();
  const [verifyUser] = useVerifyUserMutationMutation();
  const [batchVerify, { isLoading: batchProcessing }] = useBatchVerifyUsersMutation();
  const [reviewAppeal] = useReviewAppealMutation();
  const [rejectionNotes, setRejectionNotes] = useState<Record<string, string>>({});
  const [appealNotes, setAppealNotes] = useState<Record<number, string>>({});
  const [previewDoc, setPreviewDoc] = useState<string | null>(null);
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());

  const handleSearch = () => setSearchQuery(search);

  const allUsers = [...(data?.tenants ?? []), ...(data?.managers ?? []), ...(data?.landlords ?? [])];
  const pendingUsers = [
    ...(pendingData?.tenants ?? []),
    ...(pendingData?.managers ?? []),
  ].filter((u: any) => u.verificationStatus === "pending");

  const handleVerify = async (cognitoId: string, userType: string, action: "verify" | "unverify") => {
    const note = action === "unverify" ? rejectionNotes[cognitoId] : undefined;
    await verifyUser({ cognitoId, userType, action, note });
    if (note) {
      setRejectionNotes((prev) => { const next = { ...prev }; delete next[cognitoId]; return next; });
    }
  };

  const toggleSelect = (cognitoId: string) => {
    setSelectedUsers((prev) => {
      const next = new Set(prev);
      if (next.has(cognitoId)) next.delete(cognitoId);
      else next.add(cognitoId);
      return next;
    });
  };

  const selectAll = () => {
    if (selectedUsers.size === pendingUsers.length) {
      setSelectedUsers(new Set());
    } else {
      setSelectedUsers(new Set(pendingUsers.map((u: any) => u.cognitoId)));
    }
  };

  const handleBatchVerify = async (action: "verify" | "unverify") => {
    const users = pendingUsers
      .filter((u: any) => selectedUsers.has(u.cognitoId))
      .map((u: any) => ({ cognitoId: u.cognitoId, userType: u.userType }));
    await batchVerify({ users, action });
    setSelectedUsers(new Set());
  };

  const handleReviewAppeal = async (id: number, action: "approve" | "reject") => {
    const note = appealNotes[id];
    await reviewAppeal({ id, action, note });
    setAppealNotes((prev) => { const next = { ...prev }; delete next[id]; return next; });
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">User Management</h1>
        <p className="text-muted-foreground text-sm mt-1">View and manage platform users</p>
      </div>

      {/* Main Tabs */}
      <div className="flex gap-2 border-b border-border/50 pb-3">
        <button
          onClick={() => setActiveTab("all")}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
            activeTab === "all"
              ? "bg-primary-700 text-white shadow-sm"
              : "bg-card text-muted-foreground border border-border/50 hover:bg-muted"
          }`}
        >
          <Users className="w-4 h-4 inline mr-1.5" />
          All Users
        </button>
        <button
          onClick={() => setActiveTab("pending")}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-all relative ${
            activeTab === "pending"
              ? "bg-primary-700 text-white shadow-sm"
              : "bg-card text-muted-foreground border border-border/50 hover:bg-muted"
          }`}
        >
          <Clock className="w-4 h-4 inline mr-1.5" />
          Pending Verification
          {pendingUsers.length > 0 && (
            <span className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
              {pendingUsers.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab("appeals")}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-all relative ${
            activeTab === "appeals"
              ? "bg-primary-700 text-white shadow-sm"
              : "bg-card text-muted-foreground border border-border/50 hover:bg-muted"
          }`}
        >
          <Scale className="w-4 h-4 inline mr-1.5" />
          Appeals
          {(pendingAppeals?.length ?? 0) > 0 && (
            <span className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-purple-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
              {pendingAppeals?.length}
            </span>
          )}
        </button>
      </div>

      {/* ─── All Users Tab ─── */}
      {activeTab === "all" && (
        <>
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex gap-2">
              {[
                { key: "", label: "All Users" },
                { key: "tenant", label: "Tenants" },
                { key: "manager", label: "Managers" },
                { key: "landlord", label: "Landlords" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setUserType(tab.key)}
                  className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                    userType === tab.key
                      ? "bg-foreground/10 text-foreground border border-border"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by name or email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                className="pl-10 rounded-xl border-border/50"
              />
            </div>
          </div>

          <div className="bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden">
            {isLoading ? (
              <div className="flex items-center justify-center py-20">
                <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border/50">
                      <th className="px-6 py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">User</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Contact</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Type</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Joined</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {allUsers.map((user: any, i: number) => (
                      <motion.tr
                        key={user.cognitoId}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: i * 0.03 }}
                        className="hover:bg-muted/50 transition-colors"
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <Avatar className="h-9 w-9">
                              <AvatarFallback className={`text-xs font-semibold ${
                                user.userType === "tenant" ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" : user.userType === "landlord" ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" : "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
                              }`}>
                                {user.name?.charAt(0)?.toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div>
                              <p className="font-medium text-foreground">{user.name}</p>
                              {user.userType === "landlord" && user.propertyCount !== undefined && (
                                <p className="text-[10px] text-muted-foreground mt-0.5">{user.propertyCount} {user.propertyCount === 1 ? "property" : "properties"}</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-sm text-muted-foreground">{user.email}</p>
                          <p className="text-xs text-muted-foreground">{user.phoneNumber || "No phone"}</p>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${
                            user.userType === "tenant"
                              ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                              : user.userType === "landlord"
                              ? "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                              : "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"
                          }`}>
                            {user.userType === "tenant" ? "Tenant" : user.userType === "landlord" ? "Landlord" : "Manager"}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          {user.isVerified ? (
                            <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                              <ShieldCheck className="w-4 h-4" />
                              <span className="text-xs font-medium">Verified</span>
                            </div>
                          ) : user.verificationStatus === "pending" ? (
                            <div className="flex items-center gap-1.5 text-blue-500">
                              <Clock className="w-4 h-4" />
                              <span className="text-xs font-medium">Pending</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-muted-foreground">
                              <Shield className="w-4 h-4" />
                              <span className="text-xs">Unverified</span>
                            </div>
                          )}
                        </td>
                        <td className="px-6 py-4 text-sm text-muted-foreground">
                          {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : "—"}
                        </td>
                        <td className="px-6 py-4">
                          {user.isVerified ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-xs h-8 text-red-600 border-red-200 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-950/30"
                              onClick={() => handleVerify(user.cognitoId, user.userType, "unverify")}
                            >
                              <XCircle className="w-3.5 h-3.5 mr-1" />
                              Revoke
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              className="text-xs h-8 bg-emerald-600 text-white hover:bg-emerald-700"
                              onClick={() => handleVerify(user.cognitoId, user.userType, "verify")}
                            >
                              <CheckCircle className="w-3.5 h-3.5 mr-1" />
                              Verify
                            </Button>
                          )}
                        </td>
                      </motion.tr>
                    ))}
                    {allUsers.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-6 py-16 text-center">
                          <Users className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                          <p className="text-muted-foreground text-sm">No users found</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <p className="text-sm text-muted-foreground">Showing {allUsers.length} of {data?.total ?? 0} users</p>
        </>
      )}

      {/* ─── Pending Verification Tab ─── */}
      {activeTab === "pending" && (
        <div className="bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden">
          {pendingLoading ? (
            <div className="flex items-center justify-center py-20">
              <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : pendingUsers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mb-4">
                <ShieldCheck className="w-7 h-7 text-muted-foreground" />
              </div>
              <h4 className="font-semibold text-foreground mb-1">No pending verifications</h4>
              <p className="text-sm text-muted-foreground max-w-xs">
                All verification requests have been processed. New requests will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {/* Select All Header */}
              {pendingUsers.length > 0 && (
                <div className="px-5 py-3 bg-muted/30 flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selectedUsers.size === pendingUsers.length && pendingUsers.length > 0}
                    onChange={selectAll}
                    className="rounded"
                  />
                  <span className="text-xs text-muted-foreground">
                    {selectedUsers.size > 0 ? `${selectedUsers.size} selected` : "Select all"}
                  </span>
                </div>
              )}
              {pendingUsers.map((user: any) => (
                <div key={user.cognitoId} className="p-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={selectedUsers.has(user.cognitoId)}
                      onChange={() => toggleSelect(user.cognitoId)}
                      className="rounded flex-shrink-0"
                    />
                    <Avatar className="h-11 w-11 flex-shrink-0">
                      <AvatarFallback className={`text-sm font-semibold ${
                        user.userType === "tenant" ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" : "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
                      }`}>
                        {user.name?.charAt(0)?.toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="font-medium text-foreground truncate">{user.name}</p>
                      <p className="text-xs text-muted-foreground">{user.email}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium ${
                          user.userType === "tenant"
                            ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                            : "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"
                        }`}>
                          {user.userType === "tenant" ? "Tenant" : "Manager"}
                        </span>
                        {user.verificationDocUrl && (
                          <div className="flex items-center gap-2">
                            <a
                              href={user.verificationDocUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[10px] text-primary-600 dark:text-primary-400 hover:underline"
                            >
                              <FileText className="w-3 h-3" />
                              View Document
                            </a>
                            {!user.verificationDocUrl.endsWith(".pdf") && (
                              <button
                                onClick={() => setPreviewDoc(user.verificationDocUrl)}
                                className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
                              >
                                <Eye className="w-3 h-3" />
                                Preview
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 flex-shrink-0 lg:w-64">
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        className="text-xs h-9 bg-emerald-600 text-white hover:bg-emerald-700"
                        onClick={() => handleVerify(user.cognitoId, user.userType, "verify")}
                      >
                        <CheckCircle className="w-3.5 h-3.5 mr-1" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-9 text-red-600 border-red-200 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-950/30"
                        onClick={() => handleVerify(user.cognitoId, user.userType, "unverify")}
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1" />
                        Reject
                      </Button>
                    </div>
                    <Textarea
                      placeholder="Rejection reason (optional)..."
                      value={rejectionNotes[user.cognitoId] || ""}
                      onChange={(e) => setRejectionNotes((prev) => ({ ...prev, [user.cognitoId]: e.target.value }))}
                      className="text-xs h-16 resize-none rounded-lg"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {/* Batch Action Bar */}
      {activeTab === "pending" && selectedUsers.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-card border border-border shadow-2xl rounded-2xl px-6 py-3 flex items-center gap-4">
          <span className="text-sm font-medium text-foreground">{selectedUsers.size} selected</span>
          <Button
            size="sm"
            className="text-xs bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl"
            onClick={() => handleBatchVerify("verify")}
            disabled={batchProcessing}
          >
            {batchProcessing ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5 mr-1" />}
            Approve All
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-xs text-red-600 border-red-200 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-950/30 rounded-xl"
            onClick={() => handleBatchVerify("unverify")}
            disabled={batchProcessing}
          >
            {batchProcessing ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <XCircle className="w-3.5 h-3.5 mr-1" />}
            Reject All
          </Button>
          <button
            onClick={() => setSelectedUsers(new Set())}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        </div>
      )}

      {/* ─── Appeals Tab ─── */}
      {activeTab === "appeals" && (
        <div className="bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden">
          {appealsLoading ? (
            <div className="flex items-center justify-center py-20">
              <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : !pendingAppeals || pendingAppeals.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mb-4">
                <Scale className="w-7 h-7 text-muted-foreground" />
              </div>
              <h4 className="font-semibold text-foreground mb-1">No pending appeals</h4>
              <p className="text-sm text-muted-foreground max-w-xs">
                All appeals have been reviewed. New appeals will appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {pendingAppeals.map((appeal: any) => (
                <div key={appeal.id} className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-10 w-10">
                        <AvatarFallback className={`text-xs font-semibold ${
                          appeal.userType === "tenant" ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" : "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
                        }`}>
                          {appeal.user?.name?.charAt(0)?.toUpperCase() || "?"}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="font-medium text-foreground text-sm">{appeal.user?.name || "Unknown"}</p>
                        <p className="text-xs text-muted-foreground">{appeal.user?.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium ${
                        appeal.userType === "tenant"
                          ? "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                          : "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"
                      }`}>
                        {appeal.userType === "tenant" ? "Tenant" : "Manager"}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(appeal.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  {/* Original rejection reason */}
                  {appeal.user?.verificationNote && (
                    <div className="bg-red-50 dark:bg-red-950/20 rounded-lg p-3">
                      <p className="text-[10px] font-medium text-red-600 dark:text-red-400 uppercase tracking-wider mb-1">Original Rejection</p>
                      <p className="text-xs text-red-700 dark:text-red-300">{appeal.user.verificationNote}</p>
                    </div>
                  )}

                  {/* Appeal reason */}
                  <div className="bg-purple-50 dark:bg-purple-950/20 rounded-lg p-3">
                    <p className="text-[10px] font-medium text-purple-600 dark:text-purple-400 uppercase tracking-wider mb-1">Appeal Reason</p>
                    <p className="text-xs text-foreground">{appeal.reason}</p>
                  </div>

                  {/* Supporting documents */}
                  {appeal.documentUrls?.length > 0 && (
                    <div className="flex gap-2 flex-wrap">
                      {appeal.documentUrls.map((url: string, i: number) => (
                        <a
                          key={i}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[10px] text-primary-600 dark:text-primary-400 hover:underline"
                        >
                          <FileText className="w-3 h-3" />
                          Document {i + 1}
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Verification doc */}
                  {appeal.user?.verificationDocUrl && (
                    <div className="flex items-center gap-2">
                      <a
                        href={appeal.user.verificationDocUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] text-primary-600 dark:text-primary-400 hover:underline"
                      >
                        <FileText className="w-3 h-3" />
                        Original Verification Doc
                      </a>
                      {!appeal.user.verificationDocUrl.endsWith(".pdf") && (
                        <button
                          onClick={() => setPreviewDoc(appeal.user.verificationDocUrl)}
                          className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
                        >
                          <Eye className="w-3 h-3" />
                          Preview
                        </button>
                      )}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        className="text-xs h-9 bg-emerald-600 text-white hover:bg-emerald-700"
                        onClick={() => handleReviewAppeal(appeal.id, "approve")}
                      >
                        <CheckCircle className="w-3.5 h-3.5 mr-1" />
                        Approve Appeal
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-9 text-red-600 border-red-200 hover:bg-red-50 dark:border-red-800 dark:hover:bg-red-950/30"
                        onClick={() => handleReviewAppeal(appeal.id, "reject")}
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1" />
                        Reject
                      </Button>
                    </div>
                    <Textarea
                      placeholder="Note (optional)..."
                      value={appealNotes[appeal.id] || ""}
                      onChange={(e) => setAppealNotes((prev) => ({ ...prev, [appeal.id]: e.target.value }))}
                      className="text-xs h-16 resize-none rounded-lg flex-1"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Document Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="bg-card rounded-xl max-w-2xl max-h-[80vh] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <p className="text-sm font-medium text-foreground">Document Preview</p>
              <button
                onClick={() => setPreviewDoc(null)}
                className="text-muted-foreground hover:text-foreground text-sm"
              >
                Close
              </button>
            </div>
            <div className="p-4">
              <img
                src={previewDoc}
                alt="Verification document"
                className="max-w-full max-h-[65vh] object-contain rounded-lg mx-auto"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const AdminUsersGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "Admin", "ContentModerator"]}>
    <AdminUsers />
  </RequireAdminTier>
);

export default AdminUsersGuarded;
