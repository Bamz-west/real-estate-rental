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
        gradient: "from-primary-600 to-blue-700",
        step: "01",
        title: "Search for Properties",
        description: "Browse through our extensive collection of rental properties in your desired location across Nigeria."
    },
    {
        icon: CalendarCheck,
        gradient: "from-emerald-500 to-teal-600",
        step: "02",
        title: "Book Your Rental",
        description: "Found the perfect place? Apply online with just a few clicks and get a response within 48 hours."
    },
    {
        icon: Smile,
        gradient: "from-violet-500 to-purple-600",
        step: "03",
        title: "Move In & Enjoy",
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
        <div className="max-w-6xl mx-auto px-6 sm:px-8 lg:px-12">
            <motion.div variants={itemVariants} className="text-center mb-16">
                <span className="inline-flex items-center gap-2 bg-primary-100 dark:bg-primary-900/50 text-primary-700 dark:text-primary-300 text-sm font-semibold px-4 py-1.5 rounded-full mb-4">
                    How it works
                </span>
                <h2 className="text-3xl lg:text-4xl font-bold text-foreground mt-3">
                    Three simple steps to your new home
                </h2>
                <p className="text-muted-foreground mt-4 max-w-xl mx-auto">
                    Finding and renting your dream home has never been easier. Here&apos;s how it works.
                </p>
            </motion.div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                {steps.map((step, index) => (
                    <motion.div
                        key={index}
                        variants={itemVariants}
                        className="relative text-center p-5 sm:p-8"
                    >
                        {index < steps.length - 1 && (
                            <div className="hidden md:block absolute top-16 right-0 w-1/2 border-t-2 border-dashed border-border translate-x-1/2" />
                        )}

                        <div className="relative inline-flex">
                            <div className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${step.gradient} flex items-center justify-center mx-auto mb-6 shadow-lg`}>
                                <step.icon className="w-7 h-7 text-white" />
                            </div>
                            <span className="absolute -top-2 -right-2 w-7 h-7 bg-primary-100 dark:bg-primary-900 text-primary-700 dark:text-primary-300 rounded-lg text-xs font-bold flex items-center justify-center">
                                {step.step}
                            </span>
                        </div>

                        <h3 className="text-lg font-semibold text-foreground mb-2">{step.title}</h3>
                        <p className="text-muted-foreground text-sm leading-relaxed">{step.description}</p>
                    </motion.div>
                ))}
            </div>
        </div>
    </motion.div>
  );
}

export default DiscoverSection;
