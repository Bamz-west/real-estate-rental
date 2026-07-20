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
        title: "Verified listings",
        description: "Every listing is verified by our team. Browse with confidence knowing all properties are legitimate and up-to-date."
    },
    {
        icon: Search,
        title: "Smart search",
        description: "Filter by location, price, amenities and more. Our intelligent search helps you find exactly what you need."
    },
    {
        icon: Home,
        title: "Easy applications",
        description: "Apply to properties with a single click. Track your applications and communicate with agents seamlessly."
    },
    {
        icon: Zap,
        title: "Instant alerts",
        description: "Get notified instantly when new properties matching your criteria become available in your preferred area."
    },
    {
        icon: Users,
        title: "Trusted agents",
        description: "Connect with verified, licensed agents who have a track record of successful placements across Nigeria."
    },
    {
        icon: Lock,
        title: "Secure payments",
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
        className="py-24 px-6 sm:px-8 lg:px-12 bg-muted/30"
    >
        <div className="max-w-7xl mx-auto">
            <motion.div variants={itemVariants} className="mb-14">
                <p className="text-sm font-semibold text-primary uppercase tracking-wider">
                    Why Havyn
                </p>
                <h2 className="font-display text-3xl lg:text-[40px] font-bold tracking-tight text-foreground mt-2">
                    More than a search bar
                </h2>
                <p className="text-muted-foreground mt-3 max-w-lg">
                    Our platform makes renting simple, transparent, and stress-free for both tenants and agents.
                </p>
            </motion.div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-12">
                {features.map((feature, index) => (
                    <motion.div
                        key={index}
                        variants={itemVariants}
                    >
                        <div className="w-11 h-11 rounded-xl bg-primary-50 dark:bg-primary-950 flex items-center justify-center mb-4">
                            <feature.icon className="w-5 h-5 text-primary" />
                        </div>

                        <h3 className="text-lg font-semibold text-foreground mb-2">{feature.title}</h3>
                        <p className="text-muted-foreground text-[15px] leading-relaxed">{feature.description}</p>
                    </motion.div>
                ))}
            </div>
        </div>
    </motion.div>
  );
}

export default FeaturesSection;
