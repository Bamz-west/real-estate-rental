"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

const CallToActionSection = () => {
  return (
    <div className="py-16 sm:py-20 bg-background">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                transition={{ duration: 0.5 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="rounded-3xl bg-primary-950 dark:bg-primary-900 px-6 sm:px-12 py-16 sm:py-20 text-center"
            >
                <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white mb-5">
                    Ready when you are
                </h2>

                <p className="text-white/70 text-lg mb-10 max-w-xl mx-auto">
                    Verified homes, trusted agents, and a move-in process that
                    doesn&apos;t waste your time.
                </p>

                <div className="flex flex-col sm:flex-row justify-center gap-3">
                    <button
                        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                        className="inline-flex items-center justify-center gap-2 bg-white text-primary-950 rounded-full px-8 py-3.5 font-semibold hover:bg-white/90 transition-colors"
                    >
                        Start searching
                        <ArrowRight className="w-4 h-4" />
                    </button>

                    <Link
                        href={"/signup"}
                        className="inline-flex items-center justify-center gap-2 text-white border border-white/30 rounded-full px-8 py-3.5 font-semibold hover:bg-white/10 transition-colors"
                        scroll={false}
                    >
                        Create account
                    </Link>
                </div>
            </motion.div>
        </div>
    </div>
  )
}

export default CallToActionSection;
