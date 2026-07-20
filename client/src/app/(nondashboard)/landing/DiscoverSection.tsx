"use client";

import { motion } from "framer-motion";
import { Search, CalendarCheck, Smile } from "lucide-react";

const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
        opacity: 1,
        transition: {
            staggerChildren: 0.2
        }
    }
};

const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0 }
};

const steps = [
    {
        icon: Search,
        step: "01",
        title: "Search for properties",
        description: "Browse through our extensive collection of rental properties in your desired location across Nigeria."
    },
    {
        icon: CalendarCheck,
        step: "02",
        title: "Apply online",
        description: "Found the perfect place? Apply online with just a few clicks and get a response within 48 hours."
    },
    {
        icon: Smile,
        step: "03",
        title: "Move in and enjoy",
        description: "Complete your paperwork digitally and move into your new rental home stress-free."
    },
];

const DiscoverSection = () => {
  return (
    <motion.div
        initial="hidden"
        whileInView={"visible"}
        viewport={{ once: true, amount: 0.3 }}
        variants={containerVariants}
        className="py-24 bg-background"
    >
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
            <motion.div variants={itemVariants} className="mb-14">
                <p className="text-sm font-semibold text-primary uppercase tracking-wider">
                    How it works
                </p>
                <h2 className="font-display text-3xl lg:text-[40px] font-bold tracking-tight text-foreground mt-2">
                    Three steps to your new home
                </h2>
                <p className="text-muted-foreground mt-3 max-w-lg">
                    Finding and renting your next home has never been easier.
                </p>
            </motion.div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {steps.map((step, index) => (
                    <motion.div
                        key={index}
                        variants={itemVariants}
                        className="rounded-3xl bg-muted/50 p-8"
                    >
                        <div className="flex items-center justify-between mb-8">
                            <div className="w-11 h-11 rounded-xl bg-primary flex items-center justify-center">
                                <step.icon className="w-5 h-5 text-white" />
                            </div>
                            <span className="text-4xl font-bold text-muted-foreground/30 tabular-nums">
                                {step.step}
                            </span>
                        </div>

                        <h3 className="text-lg font-semibold text-foreground mb-2">{step.title}</h3>
                        <p className="text-muted-foreground text-[15px] leading-relaxed">{step.description}</p>
                    </motion.div>
                ))}
            </div>
        </div>
    </motion.div>
  );
}

export default DiscoverSection;
