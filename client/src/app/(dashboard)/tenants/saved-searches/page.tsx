"use client";

import {
  useGetSavedSearchesQuery,
  useCreateSavedSearchMutation,
  useDeleteSavedSearchMutation,
} from "@/state/api";
import { useRouter } from "next/navigation";
import { useDispatch } from "react-redux";
import { setFilters } from "@/state";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Trash2, Play, Bell, BellOff, Plus } from "lucide-react";
import Header from "@/components/Header";
import { motion } from "framer-motion";

const SavedSearchesPage = () => {
  const { data: searches = [], isLoading } = useGetSavedSearchesQuery();
  const [createSearch] = useCreateSavedSearchMutation();
  const [deleteSearch] = useDeleteSavedSearchMutation();
  const router = useRouter();
  const dispatch = useDispatch();

  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [alertEnabled, setAlertEnabled] = useState(false);

  const handleApply = (filters: Record<string, any>) => {
    dispatch(setFilters(filters));
    router.push("/search");
  };

  const handleDelete = async (id: number) => {
    await deleteSearch(id);
  };

  const handleCreate = async () => {
    if (!name.trim()) return;
    await createSearch({ name, filters: {}, isAlertEnabled: alertEnabled });
    setName("");
    setAlertEnabled(false);
    setShowForm(false);
  };

  const formatFilters = (filters: Record<string, any>) => {
    const parts: string[] = [];
    if (filters.location && filters.location !== "Lagos, Nigeria") parts.push(filters.location);
    if (filters.neighborhood && filters.neighborhood !== "any") parts.push(filters.neighborhood);
    if (filters.propertyType && filters.propertyType !== "any") parts.push(filters.propertyType);
    if (filters.beds && filters.beds !== "any") parts.push(`${filters.beds}+ beds`);
    if (filters.baths && filters.baths !== "any") parts.push(`${filters.baths}+ baths`);
    if (filters.priceRange?.[0] || filters.priceRange?.[1]) {
      const min = filters.priceRange[0] ? `₦${(filters.priceRange[0] / 1000).toFixed(0)}k` : "";
      const max = filters.priceRange[1] ? `₦${(filters.priceRange[1] / 1000000).toFixed(1)}M` : "";
      parts.push(min && max ? `${min}–${max}` : min || max);
    }
    if (filters.isFurnished && filters.isFurnished !== "any") parts.push("Furnished");
    if (filters.isServiced && filters.isServiced !== "any") parts.push("Serviced");
    return parts.length > 0 ? parts.join(" · ") : "All properties";
  };

  if (isLoading) return (
    <div className="flex items-center justify-center py-20">
      <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex justify-between items-start">
        <Header title="Saved Searches" subTitle="Quickly re-run your favorite property searches" />
        <Button onClick={() => setShowForm(!showForm)} className="bg-primary-700 text-white rounded-xl hover:bg-primary-800">
          <Plus className="w-4 h-4 mr-1.5" /> Save Search
        </Button>
      </div>

      {showForm && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-card rounded-2xl border border-border/50 shadow-sm p-6 space-y-4"
        >
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Save a Search</h3>
          <Input
            placeholder="Search name (e.g. 3-bed in Lekki)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-xl border-border/50"
          />
          <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={alertEnabled}
              onChange={(e) => setAlertEnabled(e.target.checked)}
              className="rounded"
            />
            Notify me when new properties match
          </label>
          <div className="flex gap-2">
            <Button onClick={handleCreate} disabled={!name.trim()} className="bg-primary-700 text-white rounded-xl hover:bg-primary-800">
              Save
            </Button>
            <Button variant="outline" className="rounded-xl" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
          </div>
        </motion.div>
      )}

      {searches.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <Search className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No saved searches yet</p>
          <p className="text-muted-foreground text-xs mt-1">Save your search filters to quickly find properties later</p>
        </div>
      ) : (
        <div className="space-y-3">
          {searches.map((search: any, i: number) => (
            <motion.div
              key={search.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="bg-card rounded-2xl border border-border/50 shadow-sm p-5 flex items-center justify-between"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <h3 className="font-semibold text-foreground truncate">{search.name}</h3>
                  {search.isAlertEnabled ? (
                    <Bell className="w-4 h-4 text-primary-600 shrink-0" />
                  ) : (
                    <BellOff className="w-4 h-4 text-muted-foreground shrink-0" />
                  )}
                </div>
                <p className="text-sm text-muted-foreground truncate">{formatFilters(search.filters)}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Saved {new Date(search.createdAt).toLocaleDateString()}
                </p>
              </div>
              <div className="flex gap-2 ml-4 shrink-0">
                <Button
                  size="sm"
                  className="rounded-xl bg-primary-700 text-white hover:bg-primary-800"
                  onClick={() => handleApply(search.filters)}
                >
                  <Play className="w-3.5 h-3.5 mr-1" /> Apply
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-muted-foreground hover:text-rose-600 hover:bg-rose-50 rounded-xl"
                  onClick={() => handleDelete(search.id)}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SavedSearchesPage;
