import { cn } from "@/lib/utils";

// Single source of truth for the Havyn brand mark. Mirrors
// public/havyn-icon.svg (color) and public/havyn-icon-dark.svg (white),
// with the source files' empty padding cropped out so the mark renders
// at its stated size everywhere it appears.
export const HavynMark = ({
  size = 28,
  white = false,
  className,
}: {
  size?: number;
  white?: boolean;
  className?: string;
}) => (
  <svg
    width={size}
    height={size}
    viewBox="-2 1 104 104"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={cn("shrink-0", className)}
  >
    <rect x="22" y="12" width="76" height="76" rx="18" fill={white ? "#ffffff" : "#2563eb"} />
    <rect x="2" y="46" width="44" height="44" rx="11" fill={white ? "#ffffff" : "#1a365d"} opacity={white ? 0.55 : 1} />
    <rect x="20" y="46" width="4" height="44" fill={white ? "#1a365d" : "#ffffff"} />
    <circle cx="76" cy="34" r="5" fill={white ? "#1a365d" : "#ffffff"} />
  </svg>
);

// Mark + lowercase wordmark, proportioned like public/havyn-logo.svg.
// Pass `white` on dark/photo backgrounds; set the wordmark colour via
// `wordmarkClassName` (e.g. "text-white" or "text-foreground").
const HavynLogo = ({
  size = 28,
  white = false,
  className,
  wordmarkClassName,
}: {
  size?: number;
  white?: boolean;
  className?: string;
  wordmarkClassName?: string;
}) => (
  <div className={cn("flex items-center", className)} style={{ gap: Math.round(size * 0.25) }}>
    <HavynMark size={size} white={white} />
    <span
      className={cn("font-display font-extrabold tracking-[-0.02em] leading-none", white ? "text-white" : "text-foreground", wordmarkClassName)}
      style={{ fontSize: Math.round(size * 0.82) }}
    >
      havyn
    </span>
  </div>
);

export default HavynLogo;
