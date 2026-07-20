import Link from "next/link";
import HavynLogo from "@/components/HavynLogo";
import { NIGERIAN_CITIES } from "@/lib/constants";

const exploreLinks = [
    { href: "/search", label: "Search homes" },
    { href: "/search?listingMode=Shortlet", label: "Shortlets" },
    { href: "/agents", label: "Agents" },
    { href: "/market-data", label: "Market data" },
    { href: "/neighborhoods", label: "Neighborhoods" },
];

const companyLinks = [
    { href: "/about", label: "About us" },
    { href: "/contact", label: "Contact" },
    { href: "/faq", label: "FAQ" },
];

const legalLinks = [
    { href: "/privacy", label: "Privacy policy" },
    { href: "/terms", label: "Terms of service" },
    { href: "/cookies", label: "Cookie policy" },
];

const FooterSection = () => {
  const cityLinks = Object.values(NIGERIAN_CITIES).map((city) => ({
    href: `/search?location=${encodeURIComponent(city.name)}&coordinates=${city.coordinates[0]},${city.coordinates[1]}`,
    label: `Rentals in ${city.name}`,
  }));

  return (
    <footer className="bg-gray-950 dark:bg-black text-gray-400 pt-16 pb-8 border-t border-gray-800">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-x-6 gap-y-10 mb-14">
                <div className="col-span-2 md:col-span-1">
                    <HavynLogo size={26} white className="mb-4" />
                    <p className="text-sm leading-relaxed text-gray-500 max-w-xs">
                        Safe. Verified. Home. The trusted platform for finding and managing rental properties across Nigeria.
                    </p>
                </div>

                <div>
                    <h4 className="text-white text-sm font-semibold mb-4">Explore</h4>
                    <ul className="space-y-3">
                        {exploreLinks.map((link) => (
                            <li key={link.label}>
                                <Link href={link.href} className="text-sm hover:text-white transition-colors">
                                    {link.label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>

                <div>
                    <h4 className="text-white text-sm font-semibold mb-4">Cities</h4>
                    <ul className="space-y-3">
                        {cityLinks.map((link) => (
                            <li key={link.label}>
                                <Link href={link.href} className="text-sm hover:text-white transition-colors">
                                    {link.label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>

                <div>
                    <h4 className="text-white text-sm font-semibold mb-4">Company</h4>
                    <ul className="space-y-3">
                        {companyLinks.map((link) => (
                            <li key={link.label}>
                                <Link href={link.href} className="text-sm hover:text-white transition-colors">
                                    {link.label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>

                <div>
                    <h4 className="text-white text-sm font-semibold mb-4">Legal</h4>
                    <ul className="space-y-3">
                        {legalLinks.map((link) => (
                            <li key={link.label}>
                                <Link href={link.href} className="text-sm hover:text-white transition-colors">
                                    {link.label}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>

            <div className="border-t border-gray-800 pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
                <p className="text-sm text-gray-500">&copy; {new Date().getFullYear()} Havyn. All rights reserved.</p>
                <div className="flex gap-6">
                    <a href="#" className="text-sm hover:text-white transition-colors">Twitter</a>
                    <a href="#" className="text-sm hover:text-white transition-colors">Instagram</a>
                    <a href="#" className="text-sm hover:text-white transition-colors">LinkedIn</a>
                </div>
            </div>
        </div>
    </footer>
  );
}

export default FooterSection;
