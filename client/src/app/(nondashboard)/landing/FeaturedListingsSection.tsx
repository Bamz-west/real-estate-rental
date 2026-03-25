"use client";

import { motion } from "framer-motion";
import { useGetFeaturedPropertiesQuery } from "@/state/api";
import { ArrowRight, Sparkles } from "lucide-react";
import Link from "next/link";
import Card from "@/components/Card";

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.1 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
};

const FeaturedListingsSection = () => {
  const { data: properties, isLoading } = useGetFeaturedPropertiesQuery();

  if (isLoading || !properties || properties.length === 0) return null;

  return (
    <div className="py-20 bg-background">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          variants={containerVariants}
        >
          {/* Header */}
          <motion.div variants={itemVariants} className="flex items-end justify-between mb-10">
            <div>
              <span className="inline-flex items-center gap-2 bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 text-sm font-semibold px-4 py-1.5 rounded-full mb-3">
                <Sparkles className="w-3.5 h-3.5" />
                Featured
              </span>
              <h2 className="text-3xl lg:text-4xl font-bold text-foreground">
                Top picks for you
              </h2>
              <p className="text-muted-foreground mt-2 max-w-lg">
                Hand-picked properties from verified agents across Nigeria
              </p>
            </div>

            <Link
              href="/search"
              className="hidden sm:inline-flex items-center gap-1.5 text-sm font-semibold text-primary-600 hover:text-primary-700 transition-colors"
            >
              View all listings
              <ArrowRight className="w-4 h-4" />
            </Link>
          </motion.div>

          {/* Property Grid */}
          <motion.div
            variants={containerVariants}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
          >
            {properties.slice(0, 8).map((property) => (
              <motion.div key={property.id} variants={itemVariants}>
                <Card
                  property={property}
                  isFavorite={false}
                  onFavoriteToggle={() => {}}
                  showFavoriteButton={false}
                  propertyLink={`/search/${property.id}`}
                />
              </motion.div>
            ))}
          </motion.div>

          {/* Mobile CTA */}
          <motion.div variants={itemVariants} className="mt-8 text-center sm:hidden">
            <Link
              href="/search"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-600"
            >
              View all listings
              <ArrowRight className="w-4 h-4" />
            </Link>
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
};

export default FeaturedListingsSection;
