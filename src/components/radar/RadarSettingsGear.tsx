"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Settings } from "lucide-react";
import {
  RadarSettingsDrawer,
  type RadarSettingsTab,
} from "@/components/radar/RadarSettingsDrawer";
import { IconButton } from "@/components/ui";

function tabFromParam(value: string | null): RadarSettingsTab | null {
  if (value === "audiences" || value === "target-groups") return "audiences";
  if (value === "verticals") return "verticals";
  return null;
}

function RadarSettingsGearInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const fromUrl = tabFromParam(searchParams.get("settings"));
  const [open, setOpen] = useState(Boolean(fromUrl));
  const [tab, setTab] = useState<RadarSettingsTab>(fromUrl ?? "audiences");

  useEffect(() => {
    const next = tabFromParam(searchParams.get("settings"));
    if (next) {
      setTab(next);
      setOpen(true);
    } else {
      setOpen(false);
    }
  }, [searchParams]);

  const writeSettingsParam = useCallback(
    (nextTab: RadarSettingsTab | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextTab) params.set("settings", nextTab);
      else params.delete("settings");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  return (
    <>
      <IconButton
        aria-label="Radar settings"
        title="Settings"
        onClick={() => {
          setTab("audiences");
          setOpen(true);
          writeSettingsParam("audiences");
        }}
      >
        <Settings className="h-4 w-4" aria-hidden />
      </IconButton>
      <RadarSettingsDrawer
        open={open}
        initialTab={tab}
        onTabChange={(next) => {
          setTab(next);
          writeSettingsParam(next);
        }}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) writeSettingsParam(null);
          else writeSettingsParam(tab);
        }}
      />
    </>
  );
}

/**
 * Gear control + settings drawer for Companies / Prospects / Search.
 * Deep-link with `?settings=audiences|verticals`.
 */
export function RadarSettingsGear() {
  return (
    <Suspense
      fallback={
        <IconButton aria-label="Radar settings" title="Settings" disabled>
          <Settings className="h-4 w-4" aria-hidden />
        </IconButton>
      }
    >
      <RadarSettingsGearInner />
    </Suspense>
  );
}
