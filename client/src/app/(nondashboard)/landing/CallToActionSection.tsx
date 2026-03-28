"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";

const CallToActionSection = () => {
  return (
    <div className="relative py-14 sm:py-20 lg:py-28 overflow-hidden bg-gradient-to-br from-primary-950 via-primary-950 to-black">
        {/* Decorative elements */}
        <div className="absolute top-0 left-1/4 w-48 sm:w-72 lg:w-96 h-48 sm:h-72 lg:h-96 bg-primary-600/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-40 sm:w-60 lg:w-80 h-40 sm:h-60 lg:h-80 bg-blue-500/5 rounded-full blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] sm:w-[450px] lg:w-[600px] h-[300px] sm:h-[450px] lg:h-[600px] bg-primary-700/5 rounded-full blur-3xl" />

        <motion.div
            initial={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.5 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="relative max-w-4xl mx-auto px-6 sm:px-8 lg:px-12 text-center"
        >
            <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-sm rounded-full px-4 py-2 mb-6 border border-white/10">
                <Sparkles className="w-4 h-4 text-primary-300" />
                <span className="text-white/80 text-sm font-medium">Join 10,000+ happy tenants</span>
            </div>

            <h2 className="text-2xl sm:text-3xl lg:text-5xl font-bold text-white mb-6">
                Ready to find your
                <span className="block bg-gradient-to-r from-primary-300 to-cyan-300 bg-clip-text text-transparent">
                    dream home?
                </span>
            </h2>

            <p className="text-white/60 text-lg mb-10 max-w-xl mx-auto">
                Join thousands of satisfied tenants who found their perfect home through Havyn.
            </p>

            <div className="flex flex-col sm:flex-row justify-center gap-4">
                <button
                    onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                    className="inline-flex items-center justify-center gap-2 bg-white text-primary-900 rounded-2xl px-8 py-4 font-semibold hover:bg-gray-100 transition-colors shadow-xl"
                >
                    Start Searching
                    <ArrowRight className="w-5 h-5" />
                </button>

                <Link
                    href={"/signup"}
                    className="inline-flex items-center justify-center gap-2 bg-white/10 backdrop-blur-sm text-white border border-white/20 rounded-2xl px-8 py-4 font-semibold hover:bg-white/20 transition-colors"
                    scroll={false}
                >
                    Create Account
                </Link>
            </div>
        </motion.div>
    </div>
  )
}

export default CallToActionSection;
