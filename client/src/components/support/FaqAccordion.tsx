"use client";

import { useState } from "react";
import { useGetFaqArticlesQuery } from "@/state/api";
import { ChevronDown, Search, HelpCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { motion, AnimatePresence } from "framer-motion";

const FaqAccordion = () => {
  const { data: articles = [] } = useGetFaqArticlesQuery();
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  const filtered = articles.filter(
    (a: any) =>
      a.title.toLowerCase().includes(search.toLowerCase()) ||
      a.content.toLowerCase().includes(search.toLowerCase())
  );

  // Group by category
  const grouped = filtered.reduce((acc: Record<string, any[]>, article: any) => {
    const cat = article.category || "General";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(article);
    return acc;
  }, {});

  if (articles.length === 0) return null;

  return (
    <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5 space-y-4">
      <div className="flex items-center gap-2">
        <HelpCircle className="w-5 h-5 text-primary-600" />
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
          Frequently Asked Questions
        </h3>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search FAQ..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 rounded-xl border-border/50"
        />
      </div>

      {Object.entries(grouped).map(([category, items]) => (
        <div key={category}>
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">{category}</p>
          <div className="space-y-1">
            {(items as any[]).map((article: any) => (
              <div key={article.id} className="border border-border/30 rounded-xl overflow-hidden">
                <button
                  onClick={() => setOpenId(openId === article.id ? null : article.id)}
                  className="w-full flex items-center justify-between p-3 text-sm font-medium text-foreground hover:bg-accent/50 transition-colors"
                >
                  {article.title}
                  <ChevronDown
                    className={`w-4 h-4 text-muted-foreground transition-transform ${
                      openId === article.id ? "rotate-180" : ""
                    }`}
                  />
                </button>
                <AnimatePresence>
                  {openId === article.id && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="px-3 pb-3 text-sm text-muted-foreground leading-relaxed">
                        {article.content}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ))}
          </div>
        </div>
      ))}

      {filtered.length === 0 && (
        <p className="text-center text-sm text-muted-foreground py-4">No matching articles found.</p>
      )}
    </div>
  );
};

export default FaqAccordion;
