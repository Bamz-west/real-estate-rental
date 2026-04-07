"use client";

import Header from "@/components/Header";
import {
  useGetAuthUserQuery,
  useGetLandlordPropertiesQuery,
  useAssignAgentMutation,
  useRemoveAgentMutation,
  useSearchManagersQuery,
} from "@/state/api";
import { UserCheck, Building, Search, CheckCircle, X, ArrowLeftRight } from "lucide-react";
import { useState, useEffect, useRef } from "react";

const AgentsPage = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const cognitoId = authUser?.cognitoInfo?.userId;
  const { data: properties, isLoading } = useGetLandlordPropertiesQuery(
    cognitoId!,
    { skip: !cognitoId }
  );
  const [assignAgent] = useAssignAgentMutation();
  const [removeAgentMutation, { isLoading: isRemoving }] = useRemoveAgentMutation();

  const [selectedProperty, setSelectedProperty] = useState("");
  const [selectedAgent, setSelectedAgent] = useState<any>(null);
  const [commission, setCommission] = useState("");

  // Agent search state
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const { data: searchResults } = useSearchManagersQuery(debouncedQuery, {
    skip: debouncedQuery.length < 2,
  });

  const handleSelectAgent = (agent: any) => {
    setSelectedAgent(agent);
    setSearchQuery("");
    setShowDropdown(false);
  };

  const handleClearAgent = () => {
    setSelectedAgent(null);
    setSearchQuery("");
  };

  const handleRemoveAgent = async (propertyId: number) => {
    if (!confirm("Remove this agent? The property will become self-managed.")) return;
    await removeAgentMutation({ propertyId });
  };

  const handleReassign = (propertyId: number) => {
    setSelectedProperty(String(propertyId));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProperty || !selectedAgent) return;

    await assignAgent({
      propertyId: Number(selectedProperty),
      managerCognitoId: selectedAgent.cognitoId,
      agentCommission: commission ? Number(commission) : undefined,
    });

    setSelectedProperty("");
    setSelectedAgent(null);
    setCommission("");
  };

  return (
    <div className="p-8">
      <Header
        title="Agent Management"
        subTitle="Assign and manage agents for your properties"
      />

      {/* Assign Agent Form */}
      <form
        onSubmit={handleAssign}
        className="mt-6 p-6 bg-card border border-border rounded-xl space-y-4"
      >
        <h3 className="font-semibold text-foreground">
          Assign Agent to Property
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-sm font-medium text-muted-foreground">
              Property
            </label>
            <select
              value={selectedProperty}
              onChange={(e) => setSelectedProperty(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              required
            >
              <option value="">Select property...</option>
              {properties?.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div ref={dropdownRef} className="relative">
            <label className="text-sm font-medium text-muted-foreground">
              Agent
            </label>

            {selectedAgent ? (
              <div className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle className="h-4 w-4 text-primary flex-shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">
                      {selectedAgent.name}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {selectedAgent.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleClearAgent}
                  className="text-xs text-muted-foreground hover:text-foreground flex-shrink-0"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="relative mt-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowDropdown(true);
                  }}
                  onFocus={() => searchQuery.length >= 2 && setShowDropdown(true)}
                  placeholder="Search by name or email..."
                  className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2 text-sm"
                />

                {showDropdown && debouncedQuery.length >= 2 && (
                  <div className="absolute z-50 mt-1 w-full max-h-60 overflow-y-auto rounded-lg border border-border bg-card shadow-lg">
                    {!searchResults || searchResults.length === 0 ? (
                      <div className="p-3 text-sm text-muted-foreground text-center">
                        No agents found
                      </div>
                    ) : (
                      searchResults.map((agent: any) => (
                        <button
                          key={agent.cognitoId}
                          type="button"
                          onClick={() => handleSelectAgent(agent)}
                          className="w-full text-left px-3 py-2.5 hover:bg-accent transition-colors border-b border-border/50 last:border-0"
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-medium text-foreground">
                                {agent.name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {agent.email}
                                {agent.agencyName && ` - ${agent.agencyName}`}
                              </p>
                            </div>
                            {agent.isVerified && (
                              <CheckCircle className="h-3.5 w-3.5 text-green-500 flex-shrink-0" />
                            )}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="text-sm font-medium text-muted-foreground">
              Commission (%)
            </label>
            <input
              type="number"
              value={commission}
              onChange={(e) => setCommission(e.target.value)}
              placeholder="e.g. 10"
              min="0"
              max="100"
              step="0.5"
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={!selectedProperty || !selectedAgent}
          className="px-6 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors"
        >
          Assign Agent
        </button>
      </form>

      {/* Current Assignments */}
      <div className="mt-8">
        <h3 className="font-semibold text-foreground mb-4">
          Current Assignments
        </h3>

        {isLoading ? (
          <div className="animate-pulse space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-16 bg-muted rounded-xl" />
            ))}
          </div>
        ) : !properties || properties.length === 0 ? (
          <div className="text-center py-12 bg-muted/50 rounded-xl">
            <Building className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
            <p className="text-muted-foreground">No properties to show.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {properties.map((property: any) => {
              const isSelfManaged = property.managerCognitoId === cognitoId;
              return (
                <div
                  key={property.id}
                  className="flex items-center justify-between p-4 bg-card border border-border rounded-xl"
                >
                  <div>
                    <p className="font-medium text-foreground">{property.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {property.location?.address}, {property.location?.city}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                      <UserCheck className="h-4 w-4 text-primary" />
                      <div className="text-right">
                        <p className="text-sm font-medium text-foreground">
                          {isSelfManaged ? "Self-managed" : property.manager?.name || "Self-managed"}
                        </p>
                        {!isSelfManaged && (
                          <p className="text-xs text-muted-foreground">
                            {property.manager?.email}
                          </p>
                        )}
                        {property.agentCommission && !isSelfManaged && (
                          <p className="text-xs text-muted-foreground">
                            {property.agentCommission}% commission
                          </p>
                        )}
                      </div>
                    </div>

                    {!isSelfManaged && (
                      <div className="flex gap-1 ml-2">
                        <button
                          onClick={() => handleReassign(property.id)}
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                          title="Reassign agent"
                        >
                          <ArrowLeftRight className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleRemoveAgent(property.id)}
                          disabled={isRemoving}
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors disabled:opacity-50"
                          title="Remove agent (self-manage)"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default AgentsPage;
