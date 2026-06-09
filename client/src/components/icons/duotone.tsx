// Bespoke duotone icon set for the Havyn admin dashboard. Each icon pairs a
// soft filled "base" shape (the duotone) with a crisp stroked detail, both
// inheriting `currentColor` so they tint to whatever badge they sit in. This
// gives the dashboard a branded identity instead of generic flat glyphs.

import * as React from "react";

type IconProps = React.SVGProps<SVGSVGElement>;

const Svg = ({ children, ...props }: IconProps & { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
    {children}
  </svg>
);

const stroke = {
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  fill: "none",
};

export const RevenueIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="currentColor" fillOpacity={0.22} />
    <path d="M12 8.5v7M9.5 11h5M9.5 13.5h5" {...stroke} />
    <circle cx="6" cy="8.5" r="0.9" fill="currentColor" />
    <circle cx="18" cy="15.5" r="0.9" fill="currentColor" />
  </Svg>
);

export const PropertyIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 20.5V8.2l7.5-4.7 7.5 4.7v12.3z" fill="currentColor" fillOpacity={0.22} />
    <path d="M4.5 20.5V8.2l7.5-4.7 7.5 4.7v12.3" {...stroke} />
    <path d="M9.5 20.5v-4.5h5v4.5M9 10.5h.5M14.5 10.5h.5" {...stroke} />
  </Svg>
);

export const UsersIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 20a6 6 0 0 1 11 0z" fill="currentColor" fillOpacity={0.22} />
    <circle cx="9" cy="7.5" r="3.2" fill="currentColor" fillOpacity={0.22} />
    <circle cx="9" cy="7.5" r="3.2" {...stroke} />
    <path d="M3.5 20a5.5 5.5 0 0 1 11 0" {...stroke} />
    <path d="M15.5 5.2a3.2 3.2 0 0 1 0 6M17 19.5a5.5 5.5 0 0 0-3-4.7" {...stroke} />
  </Svg>
);

export const ReviewIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 3.5h6.5l5.5 5.5v9.5A2 2 0 0 1 16 20.5H6A2 2 0 0 1 4 18.5v-13A2 2 0 0 1 6 3.5z" fill="currentColor" fillOpacity={0.22} />
    <path d="M12.5 3.7V9h5" {...stroke} />
    <path d="M8.5 13.5l2.2 2.2 4.3-4.3" {...stroke} />
  </Svg>
);

export const AlertIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3.5l8.5 15A1.2 1.2 0 0 1 19.4 20.5H4.6A1.2 1.2 0 0 1 3.5 18.5z" fill="currentColor" fillOpacity={0.22} />
    <path d="M12 9v4.5" {...stroke} />
    <circle cx="12" cy="16.7" r="0.95" fill="currentColor" />
  </Svg>
);

export const RevenuePulseIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" fill="currentColor" fillOpacity={0.22} />
    <path d="M5.5 14.5l3-3 2.5 2.5L15 9l3.5 3.5" {...stroke} />
    <path d="M15 9h2.5v2.5" {...stroke} />
  </Svg>
);

export const KeyIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="8" cy="8" r="4.3" fill="currentColor" fillOpacity={0.22} />
    <circle cx="8" cy="8" r="4.3" {...stroke} />
    <path d="M11 11l7.5 7.5M15.5 14.5l2-2M17.5 16.5l1.7-1.7" {...stroke} />
  </Svg>
);

export const WrenchIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14.7 3.7a5 5 0 0 0-5.4 7.9l-5.1 5.1a1.8 1.8 0 0 0 2.5 2.5l5.1-5.1a5 5 0 0 0 7.9-5.4l-2.9 2.9-2.6-.7-.7-2.6z" fill="currentColor" fillOpacity={0.22} />
    <path d="M14.7 3.7a5 5 0 0 0-5.4 7.9l-5.1 5.1a1.8 1.8 0 0 0 2.5 2.5l5.1-5.1a5 5 0 0 0 7.9-5.4l-2.9 2.9-2.6-.7-.7-2.6z" {...stroke} />
  </Svg>
);

export const ClockIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity={0.22} />
    <circle cx="12" cy="12" r="8.5" {...stroke} />
    <path d="M12 7.5V12l3 2" {...stroke} />
  </Svg>
);
