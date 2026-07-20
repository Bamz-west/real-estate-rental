"use client";

import { motion } from "framer-motion";
import { useGetFeaturedPropertiesQuery } from "@/state/api";
import { ArrowRight } from "lucide-react";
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
          <motion.div variants={itemVariants} className="flex items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-sm font-semibold text-primary uppercase tracking-wider">
                Featured this week
              </p>
              <h2 className="font-display text-3xl lg:text-[40px] font-bold tracking-tight text-foreground mt-2">
                Handpicked for you
              </h2>
              <p className="text-muted-foreground mt-3 max-w-lg">
                Properties from verified agents across Nigeria, reviewed by our team.
              </p>
            </div>

            <Link
              href="/search"
              className="hidden sm:inline-flex items-center gap-2 shrink-0 h-11 px-5 rounded-full border border-border text-sm font-semibold text-foreground hover:bg-primary hover:text-white hover:border-primary transition-colors"
            >
              View all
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
