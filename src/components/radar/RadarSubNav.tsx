"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ROUTES } from "@/lib/routes";

export type RadarSubNavItem = {
  href: string;
  label: string;
  /**
   * When set, active only if pathname equals match (exact).
   * Otherwise active if pathname === href or starts with href + "/".
   */
  exact?: boolean;
};

export function RadarSubNav({ items }: { items: RadarSubNavItem[] }) {
  const pathname = usePathname();

  return (
    <nav
      className="flex flex-wrap items-center gap-1 border-b border-border-subtle pb-px"
      aria-label="Radar section"
    >
      {items.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-md px-2.5 py-1.5 text-[13px] transition-colors ${
              active
                ? "bg-bg-muted font-medium text-text-primary"
                : "text-text-secondary hover:bg-bg-muted/70 hover:text-text-primary"
            }`}
            aria-current={active ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Subnav for Companies / Prospects / Directory / HubSpot review. */
export function radarCompaniesSubNav(
  inTargetCount: number,
  hubspotReviewCount?: number
): RadarSubNavItem[] {
  const count = inTargetCount.toLocaleString("en-US");
  return [
    {
      href: ROUTES.radarCompanies,
      label: `In target · ${count}`,
    },
    { href: ROUTES.radarProspects, label: "Prospects" },
    { href: ROUTES.radarSearch, label: "Directory" },
    {
      href: ROUTES.radarHubspotReview,
      label:
        hubspotReviewCount && hubspotReviewCount > 0
          ? `HubSpot review · ${hubspotReviewCount.toLocaleString("en-US")}`
          : "HubSpot review",
    },
  ];
}

export const RADAR_SETTINGS_SUBNAV: RadarSubNavItem[] = [
  { href: ROUTES.radarSettings, label: "Target groups", exact: true },
  { href: ROUTES.radarSettingsVerticals, label: "Verticals" },
];
