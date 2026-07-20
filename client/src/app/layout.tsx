import { Geist_Mono, Plus_Jakarta_Sans, Poppins } from "next/font/google";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import Providers from "./providers";
import { Toaster } from "@/components/ui/sonner";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Body font — geometric grotesque, used everywhere via `font-sans`.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

// Display font — headings and the logo wordmark via `font-display`.
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
});

export const metadata: Metadata = {
  title: "Havyn — Safe. Verified. Home.",
  description: "Discover verified rental properties across Nigeria. Compare, connect, and move in with confidence.",
  icons: {
    icon: "/havyn-icon.svg",
    apple: "/havyn-icon.svg",
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Havyn",
  },
};

export const viewport: Viewport = {
  themeColor: "#1a365d",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistMono.variable} ${jakarta.variable} ${poppins.variable} font-sans antialiased`}
      >
        <Providers>
          {children}
        </Providers>
        
        <Toaster />
      </body>
    </html>
  )
};
