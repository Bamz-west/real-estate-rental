"use client";

import { motion } from "framer-motion";
import { Shield, Search, Home, Zap, Users, Lock } from "lucide-react";

const containerVariants = {
    hidden: { opacity: 0, y: 40 },
    visible: {
        opacity: 1,
        y: 0,
        transition: {
            duration: 0.5,
            staggerChildren: 0.15
        }
    }
};

const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0 }
};

const features = [
    {
        icon: Shield,
        iconColor: "text-emerald-600 dark:text-emerald-400",
        bg: "bg-emerald-100 dark:bg-emerald-500/20",
        title: "Verified Listings",
        description: "Every listing is verified by our team. Browse with confidence knowing all properties are legitimate and up-to-date."
    },
    {
        icon: Search,
        iconColor: "text-primary-600 dark:text-primary-400",
        bg: "bg-primary-100 dark:bg-primary-500/20",
        title: "Smart Search",
        description: "Filter by location, price, amenities and more. Our intelligent search helps you find exactly what you need."
    },
    {
        icon: Home,
        iconColor: "text-violet-600 dark:text-violet-400",
        bg: "bg-violet-100 dark:bg-violet-500/20",
        title: "Easy Applications",
        description: "Apply to properties with a single click. Track your applications and communicate with agents seamlessly."
    },
    {
        icon: Zap,
        iconColor: "text-amber-600 dark:text-amber-400",
        bg: "bg-amber-100 dark:bg-amber-500/20",
        title: "Instant Alerts",
        description: "Get notified instantly when new properties matching your criteria become available in your preferred area."
    },
    {
        icon: Users,
        iconColor: "text-cyan-600 dark:text-cyan-400",
        bg: "bg-cyan-100 dark:bg-cyan-500/20",
        title: "Trusted Agents",
        description: "Connect with verified, licensed agents who have a track record of successful placements across Lagos."
    },
    {
        icon: Lock,
        iconColor: "text-rose-600 dark:text-rose-400",
        bg: "bg-rose-100 dark:bg-rose-500/20",
        title: "Secure Payments",
        description: "Pay rent securely through our integrated payment system. Full transaction history and digital receipts."
    },
];

const FeaturesSection = () => {
  return (
    <motion.div
        initial="hidden"
        whileInView={"visible"}
        viewport={{ once: true, amount: 0.2 }}
        variants={containerVariants}
        className="py-24 px-6 sm:px-8 lg:px-12 bg-muted/50"
    >
        <div className="max-w-6xl mx-auto">
            <motion.div variants={itemVariants} className="text-center mb-16">
                <span className="inline-flex items-center gap-2 bg-primary-100 dark:bg-primary-900/50 text-primary-700 dark:text-primary-300 text-sm font-semibold px-4 py-1.5 rounded-full mb-4">
                    Why Havyn
                </span>
                <h2 className="text-3xl lg:text-4xl font-bold text-foreground mt-3">
                    Everything you need to find home
                </h2>
                <p className="text-muted-foreground mt-4 max-w-xl mx-auto">
                    Our platform makes renting simple, transparent, and stress-free for both tenants and agents.
                </p>
            </motion.div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {features.map((feature, index) => (
                    <motion.div
                        key={index}
                        variants={itemVariants}
                        className="relative bg-card rounded-2xl p-5 sm:p-8 border border-border/50 hover:shadow-xl hover:border-border transition-all duration-300 group overflow-hidden"
                    >
                        <div className={`w-12 h-12 rounded-xl ${feature.bg} flex items-center justify-center mb-5 group-hover:scale-110 transition-transform`}>
                            <feature.icon className={`w-6 h-6 ${feature.iconColor}`} />
                        </div>

                        <h3 className="text-lg font-semibold text-foreground mb-2">{feature.title}</h3>
                        <p className="text-muted-foreground text-sm leading-relaxed">{feature.description}</p>
                    </motion.div>
                ))}
            </div>
        </div>
    </motion.div>
  );
}

export default FeaturesSection;
