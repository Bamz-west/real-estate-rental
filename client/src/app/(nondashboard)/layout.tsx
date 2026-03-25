"use client";

import Navbar from "@/components/Navbar";
import { NAVBAR_HEIGHT } from "@/lib/constants";
import { usePathname } from "next/navigation";

const Layout = ({ children }: { children: React.ReactNode }) => {
  const pathname = usePathname();

  const isLandingPage = pathname === "/";

  return (
    <div className="h-full w-full">
      <Navbar />

      <main
        className="h-full flex w-full flex-col"
        style={{ paddingTop: isLandingPage ? 0 : `${NAVBAR_HEIGHT}px` }}
      >
        {children}
      </main>
    </div>
  );
}

export default Layout;
