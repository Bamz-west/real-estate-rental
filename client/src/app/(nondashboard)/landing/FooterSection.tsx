import Link from "next/link";
import Image from "next/image";

const FooterSection = () => {
  return (
    <footer className="bg-gray-950 dark:bg-black text-gray-400 pt-16 pb-8 border-t border-gray-800">
        <div className="max-w-6xl mx-auto px-6 sm:px-8">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6 md:gap-10 mb-12">
                <div className="col-span-2 md:col-span-1">
                    <div className="flex items-end gap-1.5 mb-4">
                        <Image src="/havyn-icon.svg" alt="Havyn" width={24} height={24} className="shrink-0" />
                        <span className="text-xl font-bold text-white tracking-tight leading-none" style={{fontFamily: "var(--font-dm-sans)"}}>havyn</span>
                    </div>
                    <p className="text-sm leading-relaxed text-gray-500">
                        Safe. Verified. Home. The trusted platform for finding and managing rental properties across Nigeria.
                    </p>
                </div>

                <div>
                    <h4 className="text-white text-sm font-semibold uppercase tracking-wider mb-4">Company</h4>
                    <ul className="space-y-3">
                        <li><Link href="/about" className="text-sm hover:text-white transition-colors">About Us</Link></li>
                        <li><Link href="/contact" className="text-sm hover:text-white transition-colors">Contact</Link></li>
                        <li><Link href="/faq" className="text-sm hover:text-white transition-colors">FAQ</Link></li>
                    </ul>
                </div>

                <div>
                    <h4 className="text-white text-sm font-semibold uppercase tracking-wider mb-4">Legal</h4>
                    <ul className="space-y-3">
                        <li><Link href="/privacy" className="text-sm hover:text-white transition-colors">Privacy Policy</Link></li>
                        <li><Link href="/terms" className="text-sm hover:text-white transition-colors">Terms of Service</Link></li>
                        <li><Link href="/cookies" className="text-sm hover:text-white transition-colors">Cookie Policy</Link></li>
                    </ul>
                </div>

                <div>
                    <h4 className="text-white text-sm font-semibold uppercase tracking-wider mb-4">Connect</h4>
                    <ul className="space-y-3">
                        <li><a href="#" className="text-sm hover:text-white transition-colors">Twitter</a></li>
                        <li><a href="#" className="text-sm hover:text-white transition-colors">Instagram</a></li>
                        <li><a href="#" className="text-sm hover:text-white transition-colors">LinkedIn</a></li>
                    </ul>
                </div>
            </div>

            <div className="border-t border-gray-800 pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
                <p className="text-sm text-gray-500">&copy; {new Date().getFullYear()} Havyn. All rights reserved.</p>
                <div className="flex gap-6">
                    <Link href="/privacy" className="text-sm hover:text-white transition-colors">Privacy</Link>
                    <Link href="/terms" className="text-sm hover:text-white transition-colors">Terms</Link>
                </div>
            </div>
        </div>
    </footer>
  );
}

export default FooterSection;
